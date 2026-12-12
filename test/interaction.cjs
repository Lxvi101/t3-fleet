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
rows[2].hasPendingUserInput=true;
const tabs=window.tabs={'A:0':{sessions:{one:{title:"Docs",tabId:"one",runtime:"server"},two:{title:"Home",tabId:"two",runtime:"server"}},activeTabId:"two"}};
const devices={devices:[{hostId:"mac",id:"phone",platform:"ios",name:"Test phone"}],hosts:[],sessions:[{threadId:"0",hostId:"mac",deviceId:"phone"}]};
window.feeds=0;
window.reports=[];
const aggregateUsage=rows=>{
  const n=rows.length?1:0;
  const model={provider:"Codex",model:"gpt-6.3-astra",costUsd:7.25*n,totalTokens:1200000*n,records:n,unpricedRecords:0};
  return {...model,providers:[model],models:[model],uncachedInputTokens:250000*n,cachedInputTokens:800000*n,cacheCreationTokens:0,outputTokens:150000*n,reasoningTokens:16000*n,sessions:8*n,costQuality:{unpricedShare:0},contractMismatches:[],duplicateSources:rows.slice(1)};
};
install({
  previews:()=>tabs,runtimeId:(ref,epoch,id)=>id,
  devices:{state:()=>({_tag:"Success",value:devices})},deviceAccess:async()=>({}),
  loadDevice:async()=>({fleetStream:()=>({canvas:document.createElement("canvas"),state:{hasFrame:true}})}),
  loadBrowser:async()=>({access:async()=>({}),painter:(canvas,ready)=>({paint:ready,stop:()=>{}}),
    connect:(input,handlers)=>{window.feed=input;window.feeds++;handlers.onFrame();return {stop:()=>window.feeds--}}}),
  aggregateUsage,
store:{get:a=>a,subscribe:(a,fn)=>{const listener=()=>fn();notify.add(listener);return ()=>notify.delete(listener)}},projects:{projectsAtom:[{environmentId:'A',id:0,title:'T3 Code',workspaceRoot:'/example'}]},machines:{environmentsAtom:hosts},threads:{visibleThreadShellsAtom:rows},config:{usageSummary:q=>{reports.push(q);return q.environmentId==="C"?{_tag:"Failure"}:{_tag:"Success",value:{sources:[{status:"ok"}]}}},liveHostResources:()=>load,configValueAtom:()=>({settings:{enableDeviceSupport:true},providers:[{instanceId:'Codex',usageLimits:{windows:[{label:'Weekly',usedPercent:35}]}}]})},git:{status:()=>({_tag:'Success',value:{refName:'main',pr:{number:125,state:'open',title:'Feature'},workingTree:{files:[{path:'src/board.ts',insertions:9,deletions:1}],insertions:9,deletions:1}}})},detail:{threadAtom:({threadId})=>({projection:{providerThreads:[{id:threadId,contextUsage:{usedTokens:24000,maxTokens:128000}}],visibleTurnItems:[{item:{type:'command_execution',input:'echo '+threadId,output:'output for '+threadId}}]}})},status:t=>t.hasPendingUserInput?'input':t.id==='3'?'limited':'working',router:{navigate:r=>window.destination=r.params}});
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
    await root.getByText("Context 19%").waitFor();
    await snap("canvas");
    await page.locator(".summary button").click();
    await page.locator(".requests").getByText("Review sync changes").waitFor();
    await snap("requests");
    await page.evaluate(() => {
      rows[2].hasPendingUserInput = false;
      notify.forEach((f) => f());
    });
    await page.locator(".summary button").waitFor({ state: "detached" });
    assert.equal(await page.locator(".attention").isVisible(), false);
    assert.equal(await page.evaluate(() => window.feeds), 0);
    await root.getByLabel(/View browser/).click();
    await page.locator(".screen canvas").waitFor();
    assert.equal(await page.evaluate(() => window.feed.interactive), false);
    assert.equal(await page.evaluate(() => window.feed.tabId), "two");
    await page.getByLabel("Browser tab").selectOption({ label: "Docs" });
    await page.waitForFunction(() => window.feed.tabId === "one");
    assert.equal(await page.evaluate(() => window.feeds), 1);
    assert.equal(
      await page.evaluate(() =>
        localStorage["fleet.canvas.v1"].includes("browser"),
      ),
      false,
    );
    await page.getByLabel("Close panel").click();
    assert.equal(await page.evaluate(() => window.feeds), 0);
    await page.evaluate(() => {
      const view = document.createElement("webview");
      view.dataset.previewTab = "desktop";
      view.capturePage = async () => ({
        toDataURL: () => document.createElement("canvas").toDataURL(),
      });
      document.body.append(view);
      tabs["A:0"] = {
        sessions: {
          desktop: {
            tabId: "desktop",
            runtime: "desktop",
            navStatus: { title: "Local" },
          },
        },
      };
      notify.forEach((f) => f());
    });
    await root.getByLabel("View browser on canvas", { exact: true }).click();
    await page.getByAltText("Browser preview").waitFor();
    await page.evaluate(() => {
      delete tabs["A:0"];
      notify.forEach((f) => f());
    });
    await page.getByText("Session no longer available").waitFor();
    assert.equal(await page.locator(".screen img").count(), 0);
    await page.getByLabel("Close panel").click();
    await root.getByLabel(/View device/).click();
    await page.locator(".screen canvas").waitFor();
    await page.getByLabel("Close panel").click();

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
    await page.getByText("65% left").first().waitFor();
    await snap("weekly");
    await page.getByText("All limits", { exact: true }).click();
    await page.getByText("35% used").first().waitFor();
    await page.getByText("Activity", { exact: true }).click();
    await page
      .getByText("2 of 3 machines reporting", { exact: false })
      .waitFor();
    await page.locator(".usage-total").getByText("1.2M").waitFor();
    await page.getByText("Shared sources count once in the total.").waitFor();
    await page.getByText("30 days", { exact: true }).click();
    assert.equal(await page.evaluate(() => reports.length), 6);
    await snap("usage");
    await page.getByLabel("Filter by machine").selectOption("A");
    await page
      .getByText("1 of 1 machines reporting", { exact: false })
      .waitFor();
    await page.getByLabel("Filter by machine").selectOption("");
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
    await page.evaluate(() => {
      rows[3].hasPendingApprovals = true;
      notify.forEach((f) => f());
    });
    await page.locator(".summary button").click();
    await page.locator(".requests").getByText("Index local workspaces").click();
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
