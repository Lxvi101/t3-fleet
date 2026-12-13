# Fleet Canvas for T3 Code

See which agents are running, which threads need attention and which machines have room for more work. Fleet adds a live canvas to the T3 Code sidebar. It uses the machines already connected to your desktop.

![Fleet showing a laptop and build server with linked agent sessions and resource meters, using simulated data](docs/canvas.png)

## Install on macOS

You need a signed copy of **T3 Code (Beta)** with **View → Use Custom Frontend…** and Git. Tested with T3 Code **0.1.16**. Remote hosts can run any operating system.

```sh
curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh
```

The installer downloads the release into `~/.t3/frontend-src/fleet` and builds Fleet into `~/.t3/frontends/t3-fleet`. The build checks T3 Code's signature and runs the tests, using the app's bundled runtime, so no Node, Bun, server or MCP setup is needed. The installed app is only read, never modified. The installer also adds a small updater that rebuilds Fleet when T3 Code updates. Skip it with `sh -s -- --no-updater`.

One step stays manual, because T3 Code asks you to trust a custom frontend. Save any drafts, choose **View → Use Custom Frontend…**, press **⌘⇧G**, paste `~/.t3/frontends/t3-fleet` and choose **Trust and Use**. The frontend gets T3 Code's desktop permissions, so only approve code you trust. Then open **Fleet** at the bottom of the sidebar.

For another app location, set `T3_APP="/path/to/T3 Code (Beta).app"` before `sh`. `FLEET_VERSION=main` follows the latest code instead of the latest release.

<details>
<summary>Install by hand to review the code first</summary>

```sh
git clone --branch v1.0.0 https://github.com/Lxvi101/t3-grid.git "$HOME/.t3/frontend-src/fleet"
cd "$HOME/.t3/frontend-src/fleet"
./build.sh
./install-updater.sh   # optional
```

Then select the folder in T3 Code as above.
</details>

The [legacy standalone dashboard](https://github.com/Lxvi101/t3-grid/tree/legacy) has its own installer. Keep existing standalone installations in a separate directory.

## Update or remove

Run the install command again to update to the latest release. It keeps your canvas, refuses to overwrite local changes, and a checkout that follows a branch, like `main`, stays on it. If the old interface is still visible, press **⌘⇧R** in T3 Code.

To remove Fleet, first choose **View → Restore Bundled Frontend** in T3 Code, then run:

```sh
curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh -s -- --uninstall
```

This removes the updater and the built frontend and leaves the source checkout for you to delete.

## Explore the graph

* **Live** shows active work, requests for input, and their parents. **24h** and **7d** include recent threads available to T3's sidebar. On first open without active work or saved items, Fleet selects **24h**.
* Choose a machine or press **/** to search. Matching children retain their parents for context. A dashed line indicates a relationship across machines.
* Drag the canvas to pan. Pinch or use **+** and **−** to zoom, **0** for actual size, and **F** to fit the graph.
* **Needs input** lists online threads matching the filters with a pending question or approval, including a request from a subagent. Choose a request to open its thread. Rate limits and guest messages have separate states.
* Select a card to open its thread. A provider subagent without its own thread opens the parent. **Esc** clears a search or returns to the workspace.

## One canvas

Drag a thread to pin it, or use its pin icon. Drag the lower-right corner to resize it. Wires, frames and attached panels follow while you drag, and letting go changes nothing further. Pinned threads stay in **Live** after finishing while T3 still lists them. Unpin to reset a position. An attached note keeps its thread in **Live** until the note is emptied, as does an open panel while it stays open. Search and machine filters still apply.

**Projects** keeps the machine graph and wraps each machine’s threads in a colored frame per project, with a thread’s subagents in its frame. Threads without a project stay loose under their machine. Drag a frame by its title, or click the chevron to collapse it. Card positions you set in either mode are kept separately, so switching never disturbs the other arrangement. **F** brings everything back into view.

Click a card for a **quick view**: T3’s own thread view grows out of the card into a window over the canvas, like Little Arc, so you can read, scroll and reply without leaving Fleet. Click outside or press **Esc** to dismiss it. **Open** (or the ↗ on a card) switches to the thread in T3. Requests in **Needs input** open the same way.

The **shelf** at the bottom lists open threads that aren’t on the canvas. Rest on one to preview its latest messages, move onto the preview to scroll it, and click for a quick view. Drag a thread onto the canvas to place it there. The view and the other cards stay where they are. In **Projects**, a thread dropped on or near its project’s frame stays at that spot. Dropped elsewhere, it moves into the frame below the frame’s cards, and the view eases over if the frame is off screen. A project without a frame yet gets one at the drop point. Settled and snoozed threads stay off the shelf, as in T3’s sidebar. The shelf button collapses it to a count, and it hides itself when every open thread is already on the canvas. Search and the machine filter apply to it too.

Right-click empty canvas to start a **new session**, or to add a **note**, a **web preview** or a **terminal** at that spot. **New session** lists each machine, then that machine’s projects plus **Scratch** for work without a project. Right-click a project’s frame for **New session in** that project, or a thread for **New session here**. The new session opens as a T3 draft in the quick view. Once you send the first message, the thread appears where you opened the menu. The terminal menu lists each machine, then that machine’s projects plus its root folder. Long lists scroll, and typing filters them. Menus use a safe triangle: moving toward an open submenu never switches to a row you cross on the way. Right-click a thread for its actions, including **Terminal here**, which opens a shell in the thread’s folder next to the card. Terminals are real shells from T3’s terminal service, drawn with T3’s own renderer. Leaving Fleet only detaches them, so they keep running and reattach when you return. **End terminal** stops the shell. For typing or selecting text at other zoom levels, use the expand button. Added objects float over the graph and never push cards aside.

Thread panels open as popovers beside their card and never move other cards or the view. They follow the card as you pan. Use the expand button for a larger view. **Esc** or a click on empty canvas closes the popover. The pin button leaves the panel on the canvas at the same spot, still live. Pinned panels follow their thread, float over other cards instead of pushing them, and can be dragged and resized. A thread’s button brings its pinned panel into view. Live browser and device views stay pinned until you leave Fleet.

* The terminal icon opts a session into a read-only feed of recent commands, output, messages and file changes. Fleet reads its text from T3 while the popover is open. Close it to opt out. Provider children without their own T3 thread use the parent session.
* The branch icon opens T3’s working-tree status, changed files, line counts and available pull request details. Multiple sessions sharing a checkout see the same changes.
* A green browser or phone button means T3 has an open tab or device session attached to that thread. Select it to open a view-only preview. Switch tabs or devices from the viewer. Closing the panel or leaving Fleet releases the viewer and keeps the agent session running. Fleet does not save these panels or their contents.
* The globe opens a sandboxed preview. Enter a loopback URL such as `localhost:5173` and press **Load**. The address must be reachable on this Mac. Use a local forwarded port for a remote server. The URL is remembered and reloaded when the panel reopens. Credentials, query strings and fragments are excluded. Sites can block embedding.
* **Note** creates a free-standing note. The note icon on a thread opens that thread’s note, and a dot marks threads that have one. Add checklist items, paste or drop a screenshot, or use the image button. Images are resized to at most 1400 pixels along the long edge. Notes are private to the local frontend and never sent to agents by Fleet.

The canvas lives in this desktop profile’s local storage under `fleet.canvas.v1`. Rebuilding the frontend leaves the data in place. Clearing app storage can remove it. Attachments share the browser storage quota. The canvas is local to this Mac, with no cross-device sync.

## Usage

**Weekly** opens first. Each provider and model pool shows the percentage **left** and its reset time, with the most depleted accounts first. A machine can report token history without providing a weekly quota. **All limits** shows each reported window as a percentage **used**.

**Activity** reads T3’s system-wide usage reports for today or the last 7, 30 or 90 calendar days. The machine selector applies. Searching or collapsing the graph does not hide usage. Combined totals use T3’s shared-source handling, so the sum of individual machine rows can be higher. Cache reads and writes count toward processed tokens. Reasoning is included in output. Estimated API value can differ from subscription charges. A thread’s **Context** percentage only measures its current context window.

Choose **Open T3 Usage** to review access when a machine requests permission. The native prompt lets you select which agents may report system-wide usage, including sessions outside T3. Fleet marks unavailable sources and machines in the report.

## Machine resources

Click **Machines** or the meters on any machine to compare all connected hosts, including idle ones. T3’s host feed supplies system-wide CPU utilization, logical CPU count, and available and total RAM about every 15 seconds while Fleet is open. RAM usage is the share of total memory that T3 reports as unavailable. A dash means no current reading. Fleet drops stale samples after 35 seconds.

**Monitor GPU** opts a single host into GPU sampling until you stop it or leave Fleet. It opens a dedicated T3 terminal with a unique ID and issues fixed read-only commands. It never uses an agent’s terminal. Fleet requests closure and deletion of that terminal’s T3 history when monitoring stops. No monitoring service or extra agent is installed.

* On macOS, Fleet reads device utilization from IOAccelerator via ioreg.
* On Windows, Fleet sums per-process counters for each engine and shows the busiest engine.
* On Linux, Fleet uses the busiest GPU reported by nvidia-smi or the DRM gpu_busy_percent counter when available.

GPU metrics differ by driver. An unsupported counter stays blank. For additional coding agents, check available RAM and sustained CPU load first. GPU matters most when the work involves local inference, rendering or another GPU workload.

## Automatic updates

The macOS LaunchAgent `local.t3code.fleet-rebuild` checks the installed T3 Code (Beta) app at login, when the app or T3 startup version changes, and every 15 minutes in case a filesystem event was missed. It exits after each check. It skips work when another frontend is selected or the installed version, build number, and app archive are unchanged.

When the installation changes, the job verifies the signed application, runs the graph and canvas tests, and builds in a temporary directory. It checks the bindings, generated JavaScript syntax, and source version before swapping the build into `~/.t3/frontends/t3-fleet`. T3 watches the selected directory and can reload the workspace after a successful rebuild. The signed app is unchanged.

A failed check leaves the previous frontend in place. The job retries on the next trigger. See `~/Library/Logs/local.t3code.fleet-rebuild.log` for details. T3's internal state and router APIs can change, and the automated checks cannot detect every runtime incompatibility. If a release breaks Fleet, use **View → Restore Bundled Frontend** to recover. Review `bridge.cjs` and the sidebar selectors in `fleet.js` against the new release.

The installer sets up this job. If the app moves, run the installer again with the new absolute `T3_APP` path. The launch job is per-user. To uninstall the updater while leaving the current frontend installed, run

```sh
launchctl bootout "gui/$(id -u)/local.t3code.fleet-rebuild"
rm "$HOME/Library/LaunchAgents/local.t3code.fleet-rebuild.plist"
```

## Graph data and tests

The graph uses visible, unarchived T3 thread summaries. For live tool activity and provider-native children it subscribes to detailed projections of up to 16 active threads at once, prioritizing those with subagents, plus sessions kept on the canvas. Closing the graph releases those subscriptions. Historical coverage depends on the thread families available in the client. The old Fleet service is unused.

Run `./test/rebuild.sh` to test update detection, incompatible builds and recovery against the installed desktop client in a temporary home. `./test/install.sh` runs the installer the same way: fresh install, update, local changes, a branch checkout and uninstall. Neither touches your live frontend, launchd or clipboard.

The optional interaction test uses fixture data in an isolated Chromium window. With Playwright Core on the Node module path and Chromium installed, run `node test/interaction.cjs`. Set `CHROMIUM` to an alternate executable if needed. No browser dependency is required to build or use Fleet.


## License

[MIT](LICENSE) covers the Fleet customizations. T3 Code and the locally generated copy of its client remain subject to their own terms.
