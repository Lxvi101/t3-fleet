# Fleet for T3 Code

Fleet adds a live canvas to T3 Code, showing agent threads across your connected machines. See their status and parent–subagent connections, group them by project, and keep terminals, notes and web previews alongside your work.

![Fleet canvas with linked agent sessions](docs/canvas.png)

## Install

You need macOS, Git, and a signed **T3 Code (Beta)** app with **View → Use Custom Frontend…**. Fleet was tested with T3 Code 0.1.16; connected machines can run any OS. No separate Node, Bun, server or MCP setup is needed.

```sh
curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh
```

Save any drafts, then in T3 Code choose **View → Use Custom Frontend…**. Press **⌘⇧G**, enter `~/.t3/frontends/t3-fleet`, and choose **Trust and Use**. Custom frontends get T3 Code's desktop permissions, so only trust code you have reviewed.

The installer keeps the source at `~/.t3/frontend-src/fleet` and installs an updater that rebuilds Fleet when T3 Code changes. To skip the updater, replace `sh` above with `sh -s -- --no-updater`. If your app is not in `/Applications`, set `T3_APP` to its absolute path before running `sh`.

## Use Fleet

- Open **Fleet** at the bottom of the T3 Code sidebar. Drag the canvas to pan; pinch or use **+** and **−** to zoom. Press **F** to fit everything.
- Click a thread card to read and reply in a quick view. Drag a card to pin it in place.
- Right-click the canvas to start a session or add a terminal, note or web preview. Right-click a thread or project frame for more actions.
- Card buttons open a thread's terminal output, Git changes, web preview, browser or device. You can tap, swipe and type in a device view. A web preview of `localhost` on another machine reaches it through T3's port forwarding.
- Turn on **Projects** to group threads in project frames. Use **Live**, **24h** or **7d** to change the time range, and search or filter by machine.
- Finished or failed threads you have read before show a bell until you open them or dismiss it. **Needs input** shows threads waiting for a question or approval.

## Update or uninstall

Run the install command again to update Fleet. It preserves your canvas and refuses to overwrite local source changes. If you still see the old interface, press **⌘⇧R** in T3 Code.

To uninstall, first choose **View → Restore Bundled Frontend**, then run:

```sh
curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh -s -- --uninstall
```

This removes the built frontend and updater, but leaves the source checkout and canvas data. Canvas data is local to this Mac and can be lost if app storage is cleared. T3 Code updates can break custom frontends; restore the bundled frontend if Fleet stops working.

[MIT license](LICENSE) applies to Fleet's customizations; T3 Code has its own terms.
