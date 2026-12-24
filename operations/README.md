# Home Fleet operations

## Start a private test

Use Node 24, pnpm 11.25.0 and an empty checkout. Run `pnpm install --frozen-lockfile`, then `pnpm run build`. The server runs with Node's SQLite support and ws. No graphics card or browser is needed on the server.

In PowerShell, create a disposable world once from the repository root. Choose a new, unique parent passphrase with at least 12 characters. Do not put it in the command or in a committed file.

```powershell
$env:CLOUDBREAK_DATA = Join-Path $PWD '.cloudbreak/rehearsal'
$env:CLOUDBREAK_ADMIN = Read-Host -MaskInput 'Parent passphrase'
try { node dist-server/index.mjs --init } finally { Remove-Item Env:CLOUDBREAK_ADMIN }
node dist-server/index.mjs --check
node dist-server/index.mjs
```

Open [local Home Fleet](http://127.0.0.1:4190). On later starts use the same data path and skip initialisation. The server refuses to overwrite an existing world, create one implicitly or open an invalid save. Use Ctrl+C for a clean stop. `pnpm start` runs the separate solo host on 4173. Use an isolated checkout for `sh operations/verify.sh`, which owns ports 4173, 4291 and 4294. For a one-off checked backup, run `node dist-server/index.mjs --backup <new-directory>` with the source data path set.

The parent controls browser approval, revocation, PIN resets and recovery of unattended shared equipment. Use **Review** to load the device and pilot lists. A reset terminates that pilot's active session. Revoking a device removes its ability to see the roster or log in. The PIN is only one layer of access control. Keep the game on the private network.

## Build and release

Use an isolated checkout for release testing. Keep game data and deployment credentials outside the checkout.

### Family sky and excavation checkpoints

Planet records accept legacy cave rows and a compact `caves.runs` array in groups of five (x, first y, z, exact water head, vertical count). The reader restores the original row order before gameplay or validation. The clock stores its planet's anchor tick and hour, cycle, pause and wind settings. Existing planets without an anchor begin at morning on upgrade.

Keep the pre-switch backup paired with its old application. Earlier servers cannot read compact cave records. After new progress use the matching reader and roll forward. To verify a copy use `node dist-server/index.mjs --check` with that build and compare decoded coordinates, cargo, roster and inventory with the pre-switch snapshot.

### Multiplayer update traffic

Use the client and server from the same release. Each connection receives the planet terrain and excavations on join, change of planet or explicit sync. Routine revisions append surface edits from `editOffset` and excavations from `offset`. Clients request a full sync on a gap. Nearby water uses absolute cave indices. Each triple in `waterRuns` gives the starting row, count and index into `waterHeads`. A new layout replaces the previous one. A pressure update alone keeps the last layout. Planet resets discard it. Surface water patches follow the pilot from the first state. A checkpoint always contains all basins with full precision.

Browser WebSockets negotiate compression for large frames. Each browser acknowledges its current water update after processing it. The server keeps sending poses and waits for that receipt before calculating the next water update. Pilots above 6 km skip detailed water updates and receive a fresh nearby patch as they descend. During a remote play check, compare input acknowledgements, the newest WebSocket tick and `/health`. A socket carrying old ticks while health advances may have a backlog of scene updates.

The simulation still runs at 20 Hz. Surface water runs at 10 Hz and cave pressure at 5 Hz. At 16,384 excavated cells the server moves that planet's flood and pressure solvers to a background worker. Each batch publishes the paired surface and underground result together. The main thread retains collision, pilot controls, excavation and the last completed water state. The worker must drain before a deployment freeze. During catch-up the server sends the newest pose with all outstanding edits. Combat checkpoints coalesce on two-second boundaries. Seat, inventory and identity commits still wait for durable storage. Large worlds can pause on first load and on a synchronous save. Compare tick lateness and save duration with WebSocket and browser timings before attributing stalls to the LAN.

The one-second status heartbeat is published by one asynchronous writer using atomic rename. Slow writes coalesce into a fresh report. The controller still requires a recent idle and frozen acknowledgement before a switch. If status is stale check storage pressure as well as CPU usage.

Ship the entire dist-server directory, including hydrology.mjs. The checkpoint worker keeps its own copy of the append-only cave rows, applies new runs and full-precision water changes in order, and writes a complete SQLite world. A fresh process needs only the original save. During a flight check, look at the intervals between observed tick changes. A sequence of one tick followed by three can produce a 20 Hz average despite a visibly uneven feed.

## Water and update diagnostics

For large Home saves the coordinator divides independent cave columns among up to three pressure workers, leaving a core for gameplay on the four-core guest. A cut between two partitions rebuilds the assignments before the next exchange. One coordinator publishes the combined surface and cave results. Small worlds retain one background worker or the synchronous path.

Check the water section in control/status.json. Each solver reports pressure lanes, pending samples, completed samples, coalesced samples, last progress in Unix milliseconds and the last batch duration in milliseconds. At 10 Hz a batch of four needs to finish in under 400 ms on average. Allow startup and large topology changes to settle. If the 12 waiting samples fill, the game retains one latest sample that includes all outstanding edits and appended cells. Intermediate pressure samples can be skipped during sustained overload. The world clock continues at 20 Hz. The queue can hold at most 17 samples including four in flight. Use these counters instead of subtracting water steps from the world clock across restarts.

The server parks the simulation and continues its heartbeat while draining. Its final synchronous SQLite checkpoint can delay the next report. A report five seconds old cannot authorize a switch. Only while draining, the controller will wait up to ten more seconds for a fresh report. It still verifies the writer, world, idle interval, frozen state and exact saved tick. An unchanged completed count for 30 seconds, a persistent heartbeat gap, a new player or a different writer aborts the switch. The 60-second drain deadline and five-minute retry delay still apply. Investigate repeated retries before scheduling another window. Keep the old bundle and its data until verification completes. Install the reviewed controller separately from the game package.

Run `python3 -B tests/update_test.py` in WSL, `pnpm run build` and `pnpm run test:family`. Exercise a closed login page across a release and confirm it refreshes to the live build. On an old save with implausibly tall surface water, check the excess is credited to the flooded reach and any remaining discharge is counted as outflow. A sealed lake and a legitimate deep ocean must keep their water.
