# Chalkline

A collaborative MERN whiteboard for planning a campus event, teaching a diagram, or sketching with a teammate. Several people can draw on the same board and watch strokes appear as they happen. The example in the recorded demo is a campus festival layout.

## Run the judging demo

**Windows release ZIP.** Extract the entire archive. With Node.js 22 and MongoDB Community Server installed, double-click `Start-Chalkline.cmd`. Open http://localhost:8765 and keep the console open. The release includes the built browser app and Node server. The launcher can start a local MongoDB instance on port 27865 and stores boards under `.local/boards`. To select another MongoDB binary, set `MONGOD_PATH` to its absolute path. To use an existing database, set `MONGODB_URI` instead.

**Docker Compose.** With Docker Engine running, execute the following in the project directory. Open http://localhost:8765. The named volume holds MongoDB data across container restarts.

```sh
docker compose up --build
```

**From source.** Install Node.js 22+ and run MongoDB locally on port 27017, or set `MONGODB_URI` to a MongoDB URI containing a database name. The default is `mongodb://127.0.0.1:27017/chalkline`. Then run:

```sh
npm install
npm run build
npm start
```

Open http://localhost:8765. For an Atlas URI in PowerShell, use `$env:MONGODB_URI = 'your connection string'` in the same terminal before starting. The server accepts `PORT` and `HOST`. To demonstrate from two devices on one trusted LAN, open the host's LAN address on both devices before creating the invitation so its origin is reachable. On a single laptop use normal and private browser windows to get independent participant histories.

## Features and access

| Capability | Host | Editor | Viewer |
|---|---|---|---|
| Watch previews, view participants, export a PNG or PDF | Yes | Yes | Yes |
| Draw, erase, clear, undo and redo personal actions | Yes | Yes | |
| Choose an editor or viewer invitation | Yes | | |
| Copy the current participant invitation | | Yes | Yes |

The tools include pen, rectangle, circle, text, object eraser, preset and custom ink colors, and three stroke widths. To draw a circle, drag from its center to its edge. To erase a shape, touch its outline. Public directory links grant viewer access. Private rooms require a role-bearing invitation. Anyone holding the link can use its role. Keep the owner address private.

## Architecture and technology choices

```mermaid
flowchart TD
    A["Host and editors"] <-->|"Socket.IO over WebSocket"| S["Node.js room service"]
    V["Viewer"] <-->|"Join, snapshots, previews"| S
    A -->|"Create and discover"| E["Express HTTP routes"]
    E --> D[("MongoDB rooms")]
    S -->|"Validate role and commit"| D
    D -->|"Reload saved history"| S
```

- **React** manages forms, permissions, room state, and toolbar controls. A canvas ref handles pointer events and redraws as the pointer moves.
- **HTML5 Canvas** uses fixed 1600 × 900 coordinates. The client translates pointer positions from its displayed canvas size into board coordinates, so a phone and laptop refer to the same point.
- **Express and Socket.IO** share a Node HTTP server. HTTP handles room creation, discovery and static files. A room socket handles continuous previews, presence, and ordered updates.
- **MongoDB** stores room metadata, hashed invitation credentials, a monotonically increasing version and the edit history. A single-document version-checked update commits each board change atomically.
- **esbuild** compiles React and bundles the browser app. **jsPDF** embeds a render of the committed board onto a landscape PDF page. PNG uses the same renderer.
- **Render and Atlas** are the deployment targets. A single Render web service serves the UI and WebSockets, and Atlas stores room data independently of the app process.

## From a click to a saved whiteboard

1. The host posts a room title and visibility to `POST /api/rooms`. The server creates the room and returns invitation credentials. Only hashes are kept in the database. A shared URL carries its credential in the fragment.
2. The participant opens the page, supplies a name and joins through a Socket.IO handshake. The server resolves the role, sends the saved scene and reports room presence. A participant secret in browser storage ties undo history to that browser profile.
3. Pointer movement renders locally, then sends throttled previews. Preview messages can be dropped under load. Completed edits travel through acknowledged action messages.
4. On pointer release the server checks the role and drawing data, serializes edits to that room, saves the new history and broadcasts a snapshot. An unsuccessful save produces a visible error. Reconnection requests a new snapshot.
5. Undo toggles the author's latest active action. Redo restores their earliest undone action. New edits retire that author's redo branch. Erase and clear retain the IDs they affected, so actions by other participants can be replayed correctly.
6. Export draws committed objects to an offscreen white canvas. Downloads exclude toolbars and in-progress previews.

## Deployment and submission links

| Submission | Status |
|---|---|
| Local demo | http://localhost:8765 after startup |
| Public deployment | Pending publication |
| Public GitHub repository | Pending publication |
| Drive or YouTube recording | Pending publication. The MP4 is delivered separately. |

Publish the source to a public GitHub repository. In Render, create a Blueprint using the included `render.yaml`. Supply an Atlas connection URI as the private `MONGODB_URI` environment variable and allow the service to reach the Atlas database. Deploy one application instance. Verify `/health`, join the HTTPS room from two browser profiles, then add the confirmed public URL to the table above. Upload the MP4 to Drive with link-view access or to YouTube as an unlisted video and add its share URL.

## Verification

```sh
npm test
node tests/live.cjs
```

The first command tests history replay, branching and geometry validation. The second needs the running app and creates a private test room. It checks denied private access, viewer write rejection, previews, simultaneous submissions, author-scoped history and rejoining. Set `TEST_URL` to change the target.

For the judging walkthrough, create a private **Campus fest layout** room. Invite an editor, draw a stage and a help desk, add text and a route, then undo and redo. Invite a viewer and show a live change. Clear and undo clear, refresh, download PNG and PDF, and open a public room from the directory.

## Design limits

This implementation targets modest rooms on a single Node process. After each committed edit it writes the room's history and distributes a full scene snapshot. A 12 MiB application guard limits the room document. Large long-lived boards would benefit from separate action documents, periodic snapshots and incremental broadcasts. Multiple Node instances would also need shared presence and message routing. An interrupted preview disappears, while committed edits survive a restart. Display names are participant labels. Browser profiles and invitation possession control history and access.
