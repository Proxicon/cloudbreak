# Home Fleet operations

## Start a private test

Use Node 24, pnpm 11.25.0 and a fresh checkout. Run `pnpm install --frozen-lockfile`, then `pnpm run build`. This produces one web client in `dist/crew.html` and a matching multiplayer server in `dist-server/`. The server runs with Node’s SQLite support and ws. It needs no graphics card or browser. `/`, `/index.html` and `/crew.html` serve the same client. Legacy `/gelatin/` bookmarks redirect to `/index.html` with the query intact.

### Local Windows world

For ordinary play, follow [the Windows instructions](../README.md#start-on-this-pc). `pnpm start` and both Play launchers run the built server on `http://127.0.0.1:4173/`. `pnpm dev` rebuilds before starting it and `pnpm run preview` starts the existing build. They share `.cloudbreak/local-4173/` in that checkout. Only the launcher creates this world automatically on first use. It never substitutes a new world for a damaged one. On Windows, **Local Parent Access.cmd** displays the generated passphrase privately under the account that created the world. Use the game’s **Manage pilots & devices** for setup. Keep the whole directory private and separate from LAN storage.

For a read-only check of the running launcher, use `pnpm run test:smoke` in a second terminal. The smoke test checks the installed build, routes and audio. It starts a temporary world on a separate port and uses a fresh browser profile for device approval, pilot creation, joining and rendering. To keep the launcher itself disposable, set `CLOUDBREAK_QA_PORT` to the same unused port in both terminals before starting. Stop cleanly after the test. Unset the variable before returning to normal play.

### Dedicated rehearsal

For a separate server rehearsal, use a fresh PowerShell 7 session without deployment variables. From the repository root, create a new disposable world once. Choose a unique parent passphrase of at least 12 characters. Keep it out of command lines, logs and committed files.

```powershell
$env:CLOUDBREAK_DATA = Join-Path $PWD '.cloudbreak/rehearsal'
$env:CLOUDBREAK_ADMIN = Read-Host -MaskInput 'Parent passphrase'
try { node dist-server/index.mjs --init } finally { Remove-Item Env:CLOUDBREAK_ADMIN }
if ($LASTEXITCODE -ne 0) { throw 'Rehearsal setup failed' }
node dist-server/index.mjs --check
if ($LASTEXITCODE -ne 0) { throw 'Rehearsal check failed' }
node dist-server/index.mjs
```

Open [the rehearsal](http://127.0.0.1:4190/). On later starts use the same data path and skip initialisation. The dedicated CLI refuses to overwrite an existing world, create one implicitly or open an invalid save. Use **Ctrl+C** for a clean stop. For a checked backup, run `node dist-server/index.mjs --backup <new-directory>` with `CLOUDBREAK_DATA` set to the intended source directory. The backup contains the game database. Protect local access files separately and retain the original Windows account and checkout. Never point a rehearsal at a player’s data.

Run `sh operations/verify.sh` in an isolated checkout with ports 4173, 4291 and 4294 available. It builds both outputs, runs the logic and family suites, checks a disposable loopback launcher under `CI=1` and exercises the multiplayer client. The smoke test also uses a temporary port.

The parent controls browser approval, revocation, PIN resets and recovery of unattended shared equipment. Use **Review pilots and devices** to load the device and pilot lists. A reset terminates that pilot's active session. Revoking a device removes its ability to see the roster or log in. The PIN is only one layer of access control. Keep the game on the private network.

## Build and release

Use an isolated checkout for release testing. Keep game data and deployment credentials outside the checkout. The Woodpecker configuration, service files and host scripts are examples for a separate deployment. Reserved example addresses and hostnames stand in for site settings. GitHub does not deploy this repository to any game server. Review all site settings, account permissions, package sources and branch checks before adapting these examples.

### Reading a checkpoint during rollout

Both `--backup` and `--check` report the schema stored in the SQLite checkpoint, including when a newer reader upgrades its in-memory copy for validation. Compare world, tick and stored schema before switching. The new service writes the upgraded schema to its own copy while admissions are closed. Keep the old app and database together.

An empty server lets a slow water worker catch up when it has 12 outstanding samples. The server continues to publish its heartbeat and accept joins outside maintenance. Simulation resumes in fixed steps as capacity returns. A connected pilot always uses the normal 20 Hz scheduler. This bounds new idle work while preserving queued edits. It does not increase water throughput during active play.

## Save compatibility and recovery

Keep verified backups outside the installation. Check the matching server version before restoring a world.

### Family sky and excavation checkpoints

Planet records accept legacy cave rows and a compact `caves.runs` array in groups of five (x, first y, z, exact water head, vertical count). The reader restores the original row order before gameplay or validation. The clock stores its planet's anchor tick and hour, cycle, pause and wind settings. Existing planets without an anchor begin at morning on upgrade.

Keep the pre-switch backup paired with its old application. Earlier servers cannot read compact cave records. After new progress use the matching reader and roll forward. To verify a copy use `node dist-server/index.mjs --check` with that build and compare decoded coordinates, cargo, roster and inventory with the pre-switch snapshot.

### Family lunar flights

The server reads schemas 1 through 8. It keeps a local `before-moon.sqlite` copy for worlds older than schema 7 and a `before-oasis.sqlite` copy for worlds older than schema 8. Older worlds begin with empty water stores and no imported trees. Schema 8 persists water cargo, tanker attachments and outlets, restored terrain, species roots, planted trees, soil, drought time and tracked activities. Active pipe movement and pump commands stop on restart. A water transfer and its matching source or destination share a checkpoint. Pair the old application with a pre-upgrade backup for rollback. Keep all backups on the host and out of the release.

The ship stores the route, position, seats and hold together. Flight in open space uses Home coordinates beyond the ordinary altitude limit. Pilots there see one another separately from the pilots at Home. A driver disconnect pauses the crossing and reserves the helm for 15 seconds. Reconnect and aim at either body with F to continue. An unoccupied ship on automatic recall keeps flying through a restart or empty session. It waits outside the belt if the owner cannot accept a pickup.

After a clean build, run `node --test tests/family-lunar.test.mjs` and `node tests/family-lunar-browser.mjs`. Repeat the browser check with `miner`. Set `WWQA` to a dedicated evidence directory. The test uses a temporary database and loopback port 4897 by default. Set `LUNAR_PORT` for another test port and `LUNAR_AUDIO=1` to capture the two flight transitions. Do not use a family database for this test.

### Saving during play

The family server commits seats, inventory, mining rewards, departures and the corresponding terrain edits to the same SQLite database before sending them. Each action replaces one checksummed row. It includes new cave cells, floor changes, surface edits, prospect wear and Inferno layers since the last full checkpoint. Several actions can happen on the same tick. The background writer captures their sequence number so a later reward survives an older checkpoint.

The full writer stages compressed blocks in the inactive slot, yielding to actions between writes. One transaction switches slots and clears the actions it covered. A crash during staging leaves the previous checkpoint readable. Recovery uses the last completed water grids, pressure, room fills and dam volumes together, reopens newer craters in order and starts newly cut passages dry. Water can rewind to the latest full checkpoint after a crash. The normal final drain still waits for all water workers and saves their complete state.

A running or interrupted server uses additional tables in family.sqlite. Use this build's `--backup` and `--check` for live copies. An older server will refuse the active layout. A successful service stop folds the data back into a single world in the original layout at the applicable schema before the controller copies it. Retain the paired application and save for rollback. After new progress, stop cleanly and verify a copy before using a compatible reader. Never replace newer progress with the pre-upgrade copy.

After a build, run `node --test tests/family-action-save.test.mjs` for recovery and `node tests/family-dig-latency.mjs` for two independent sockets in generated Home and Frostfall data. The latter reports boarding, exit, first cut, stone, pose gaps, movement and reload. Set `DIG_SMALL=1` for the short fixture. Run `node tests/family-tools-browser.mjs` for actual E presses, cutting while walking into rock, tool changes and plasma impacts. Set `LARGE_HOME=1` for the 1.66 million cell browser test.

### Multiplayer update traffic

Use the client and server from the same release. Each connection receives the planet terrain, excavations and fleet on join, change of planet or explicit sync. Large cave maps group coordinate differences, counts and indices into a table of exact water levels in `caveColumns`. High-cardinality maps can fall back to `caveRuns`. Routine revisions append surface edits from `editOffset` and excavations from `offset`. Clients request a full sync on a gap. A stable fleet sends `fleetChanges` as pairs of slot and replacement vehicle. Adding, removing or reordering vehicles sends the whole fleet. WebSockets deliver these updates in order.

A surface reset prioritises cells within 448 m on each axis. Protocol 2 sends up to 480 nearby cells on reset. The older single-message path permits 4,096. Subsequent batches normally carry up to 240 cells. In protocol 2 the server samples the 44 m square under the pilot on the water clock and refreshes queued depths at send time. Distant cells gain priority while waiting. Each browser receives changes measured against its own last sent depth. Differences below one millimetre accumulate. Dry transitions, crossings of the 3 mm visibility threshold and edited beds refresh on the next applicable patch. The renderer retains other heights. A checkpoint always contains all basins with full precision.

Nearby pressure uses absolute cave indices. Each triple in `waterRuns` gives the starting row, count and index into `waterHeads`. A new layout replaces the previous one. A pressure update alone keeps the last layout. Large pressure messages arrive as `waterPart` fragments of up to 8,192 characters, alternating with surface batches. The browser applies them together on `waterEnd`. A new full map or ascent above the detail limit discards unfinished data.

Browser WebSockets negotiate compression. The server allows one write at a time per pilot and builds the next delta from the latest state. A small correction queued behind a slow compressed write may go uncompressed. Protocol 2 uses separate receipt windows for water and planetary fluids. Each accepts another update while fewer than five messages and less than 64 KiB are outstanding. Acknowledging a fragment frees transport capacity, but only a complete update advances the applied state. Older connections wait for each receipt. Starting at 8 km, pilots skip detailed water updates. They receive a fresh nearby patch on descent below 8 km, before close terrain becomes visible at 6 km. The [orbital surface](../docs/planet-flight/README.md) uses an independent receipt window to keep the visible flood and excavation state current across both thresholds and during lunar travel. Movement key presses and releases bypass the throttle on repeated input samples.

Run `node --test tests/family-remote.test.mjs` to check the wire format, pressure reassembly, fleet replacement and the delivery of busy and distant patches. To check a slow connection, compare the time of each outbound input with the first returned `ack` at or above its sequence number. Track gaps between incoming frames and the newest tick against `/health` while walking, releasing keys and toggling the jetpack. Record aggregate timings only. A socket carrying old ticks while health advances may have a backlog of scene updates. Decoded message length differs from compressed bytes on the wire.

The simulation still runs at 20 Hz. Surface water runs at 10 Hz and cave pressure at 5 Hz. At 16,384 excavated cells the server moves that planet's flood and pressure solvers to a background worker. Each batch publishes the paired surface and underground result together. The main thread retains collision, pilot controls, excavation and the last completed water state. The worker must drain before a deployment freeze. During catch-up the server sends the newest pose with all outstanding edits. Combat checkpoints coalesce on two-second boundaries. Seat, inventory and identity commits still wait for durable storage. The last pilot leaving and a driver releasing a seat save synchronously. A walker or passenger disconnect while others play requests a background checkpoint. Save and exit waits for the departure tick to reach durable storage even when the socket closes first. Large worlds can pause on first load and on a synchronous save. Compare tick lateness and save duration with WebSocket and browser timings before attributing stalls to the LAN.

The one-second status heartbeat is published by one asynchronous writer using atomic rename. Slow writes coalesce into a fresh report. The controller still requires a recent idle and frozen acknowledgement before a switch. If status is stale check storage pressure as well as CPU usage.

Ship the entire dist-server directory, including hydrology.mjs. The checkpoint worker keeps its own copy of the append-only cave rows, applies new runs and full-precision water changes in order, and writes a complete SQLite world. A fresh process needs only the original save. During a flight check, look at the intervals between observed tick changes. A sequence of one tick followed by three can produce a 20 Hz average despite a visibly uneven feed.

## Water and update diagnostics

The private `control/status.json` heartbeat reports `excavation` in bytes. Compare `heapAvailable` in the game thread's V8 heap with `available` for the process in its guest. Both must meet the save reserve, one fifth of `heapLimit` capped at 512 MiB. The current `blockedBy` value is `heap`, `ram` or null. A refused cut changes no cave rows. The warning clears on a successful check, either at the next attempt or within one simulated second. Water and lava continue to step during a drilling pause.

For large Home saves the coordinator divides independent cave columns among up to three pressure workers, leaving a core for gameplay on the four-core guest. A cut between two partitions rebuilds the assignments before the next exchange. One coordinator publishes the combined surface and cave results. Small worlds retain one background worker or the synchronous path.

Large Home, Frostfall and ocean excavations keep finite surface water and cave pressure on the worker. The game publishes the completed surface and cave heads together. Only Home splits disjoint passages across additional pressure lanes. A large dry excavation without a source or rooms needs no pressure graph.

The server build compiles the shore and inland solvers in server/swash.ts and server/inland.ts using the pinned AssemblyScript development dependency. Vite embeds the modules in the server entries. The release needs no compiler or separate WebAssembly files. Source imports and runtimes without WebAssembly keep the JavaScript solvers. Run `node --test tests/family-inland.test.mjs tests/family-swash.test.mjs tests/family-motion.test.mjs` after building to compare journal order, debits, pressure, warm restarts and memory growth.

On large Home saves the offshore grid can advance in parallel with inland water. Both grids join before pressure draws from either. In a batch with a plain surface step after a pressure step, the coordinator can start that surface step as soon as the first pressure pass accounts for all debits. The second pass moves water only between caves. Its final heads must arrive before a topology change or a batch publication.

Check each planet under `water.solvers` in `control/status.json`. Compare `completed`, `pressureSteps`, `coalesced` and `oldestMs` over a full minute after startup. Healthy workers complete about 600 water and 300 pressure steps per minute. Two ordered batches can be in flight. Their durations include time waiting for the other batch. Use differences of cumulative `cost` fields to separate preparation, surface, remaining shore wait, pressure, publication and game-thread application. These stages can overlap across batches.

At 131,072 or more inland wet slots, a backlogged Home coordinator can prioritize the area around each active pilot and recent tool contact. A focused surface step exchanges through the edge of the region. Pressure workers advance entire connected lanes. At least every fourth pressure request covers the full world. Subtract `regional` and `regionalPressure` from the completed counters to see how many unrestricted steps were requested. A single pressure worker still solves all passages. Distant water may move more slowly under load. An offshore worker outside the 1.6 km pressure view of every pilot can wait for the full step. Edits, offshore wakes and outstanding exchanges wake it earlier. Even during a focused step an offshore debit from a connected cave publishes with its pressure change. Empty worlds keep global updates. Ship `inland-lane.mjs` with the other server entries.

After a release build run `node tests/family-causeway.mjs` on a disposable machine with sufficient memory for a 4.7-million-row world. The first pilot opens a 200 m gallery. The second joins after water enters. Compare the six gauges, pose and pressure gaps, excavations, queue age, global cadence and completed SQLite checkpoints. Protocol 2 can carry 24 KiB pressure fragments when all earlier bytes are acknowledged. Otherwise the limit stays at 8 KiB. Set `CAUSEWAY_SECONDS=120` for a longer run, `CAUSEWAY_SMALL=1` for a control, `CAUSEWAY_REJOINS=6` for alternating reconnects after measurement or `CAUSEWAY_INTERRUPT=1` for a forced child exit, restart and two rejoins. An interruption verifies recovery only. Investigate any spontaneous native signal separately and keep traces private.

Solvers started on large Home grids accept six outstanding samples in batches of up to two. Other solvers accept twelve in batches of up to four. When overloaded each keeps one additional sample at the latest game time. This sample carries all outstanding terrain edits, grades, cave rows, wakes and observations, the current door state and any due pressure pass. Gate timers advance with the game. The worker routes each dam release, pump and wave in order, crediting spring discharge before release on sampled steps. It omits intervening surface and cave solves, so a sustained increase in `coalesced` means slower filling even if the queue is short. Compare the completed edit and row counts in `processed` with the new cuts. On older releases a growing backlog can delay a save or deployment. Let it drain and verify the checkpoint before switching releases. Never discard pending work or truncate the family save.

The server parks the simulation and continues its heartbeat while draining. Its final synchronous SQLite checkpoint can delay the next report. A report five seconds old cannot authorize a switch. Only while draining, the controller will wait up to ten more seconds for a fresh report. It still verifies the writer, world, idle interval, frozen state and exact saved tick. An unchanged completed count for 30 seconds, a persistent heartbeat gap, a new player or a different writer aborts the switch. The 60-second drain deadline and five-minute retry delay still apply. Investigate repeated retries before scheduling another window. Keep the old bundle and its data until verification completes. Install the reviewed controller separately from the game package.

Run `python3 -B tests/update_test.py` in WSL, `pnpm run build` and `pnpm run test:family`. Exercise a closed login page across a release and confirm it refreshes to the live build. On an old save with implausibly tall surface water, check the excess is credited to the flooded reach and any remaining discharge is counted as outflow. A sealed lake and a legitimate deep ocean must keep their water.

## Excavation save compatibility

The server reads schemas 1 through 8. Graded excavation requires at least schema 2 with per-planet `gradeVersion` 1. Floor profiles pair a cave cell with a centre height and two slopes. They must travel with the cave rows in backups. Browser playground versions are historical and independent of server schemas. Older readers cannot safely preserve graded floors.

Keep the pre-switch SQLite checkpoint and application together. Verify the world ID, saved tick, digest and idle interval before allowing a switch. If validation fails before play, roll back to the paired application and data through the controller. Once play resumes, retain the newest data and use a compatible build or a forward repair. Never downgrade the schema flag or restore an old checkpoint over new progress. Test upgrades and rollbacks on disposable copies.

### Planetary water and thermal deposits

Beacon springs use the existing version 1 stream record. Optional `drains` pairs record a slot and up to two remaining surface steps while water falls through a cut. A family viewer receives nearby depths through `tributaries` on the water receipt channel. The server keeps the full precision, momentum and discharge counters. The Inferno loader recovers lowered reservoir beds and replays saved grades to reconnect openings without cutting new rock. Vent flags travel in the nearby lava updates. They are derived from the bed on reload. The eight-field lava save format stays unchanged.

To reproduce the cut by the dam, build and run `node tests/family-tributaries.mjs` with a disposable Edge profile. Set `FAMILY_EVIDENCE` to a separate directory and repeat with `FAMILY_RENDERER=webgl` and `FAMILY_RENDERER=compat`. Run `node --test tests/family-tributaries.test.mjs tests/family-vents.test.mjs tests/family-motion.test.mjs` for conservation, saved and sealed passages, and the advancing-clock backlog test.

Planetary fluid records require at least schema 3. On opening a pre-schema-3 world the server creates a recovery copy using SQLite VACUUM INTO and renames it to `before-planet-fluids.sqlite` before admitting writers. The normal controller backup and pre-switch bundle remain the rollback pair. A copy made by the game is an extra recovery point. Avoid restoring it over later progress.

After building, run `node tests/family-coast.mjs` in an isolated checkout. It owns loopback port 4299 and a temporary database. The default two-minute run exercises three sockets, edited shores, delayed acknowledgements, a reconnect, travel, checkpoints and an empty interval. Set COAST_SECONDS to adjust the run. Compare raw fluid bytes per second with total compressed socket bytes, and watch p95 and p99 arrival gaps. Fluid updates have a separate receipt from cave and Home water. Delaying one should leave controls and the other channel moving.

### Two pilots excavating during a flood

Use `node --test tests/family-bank-edits.test.mjs tests/family-remote.test.mjs` to check cached terrain against unedited and edited samples, collapse order, repeated cuts and water delivery. After a clean build run `node tests/family-flood-perf.mjs twin` and `node tests/family-flood-perf.mjs twin-dual` with Edge WebGPU and a new `WWQA` folder for each run. Both use two authenticated pilots on a disposable server, port 4898 by default. Set `FAMILY_PORT` to choose an unused loopback port. Keep game storage out of the fixture.

Check both clients’ overlap, excavated coordinates and changing water during the cuts. Compare visible queue submissions and pose intervals with server ticks, solver steps, coalescing and save time. The second pilot renders on the same GPU in `twin-dual`. Both runs use full-size 1920 × 1080 textures. A real two-device LAN measurement still needs both PCs and the intervening network. See [Gelatin reproduction steps](../GELATIN.md#reproduce-locally).

### Full crew and long channels

After a clean build, run `node tests/family-load.mjs` from the checkout. The server child uses the Node runtime’s default heap limit, as it does under systemd. Record the available memory and competing CPU load with the results. It creates a disposable server on loopback port 4293, signs in 16 synthetic pilots and launches two independent Edge pages on Windows or Chromium pages on Linux. The remaining pilots use the same authenticated WebSocket, movement, tool, fleet and fluid protocols. One deliberately delays receipts and another disconnects and rejoins. No family data or public endpoint is needed.

| Setting | Meaning |
| --- | --- |
| `WWQA`, `LOAD_LABEL` | Existing absolute evidence directory and a unique filename stem for JSON and captures |
| `LOAD_WORLD` | `home`, `inferno` or `mixed` |
| `LOAD_SIZE` | Set to 223 for 1,939,496 additional Home cave rows. Set to 22 for a smaller worker run. |
| `LOAD_LARGE_WORLD` | Use 1 with `LOAD_WORLD=mixed`, `LOAD_SIZE=0`, `LOAD_COUNT=16`, `LOAD_WARM=42` and at least 225 measured seconds. Adds a generated 590,525-cell Home flood, two cave networks and finite shores on Home and Frostfall. Both workers must drain before measurement and sustain the per-minute water and pressure targets. |
| `LOAD_COUNT`, `LOAD_BROWSERS` | Total pilots from 3 through 16 and the number of rendered pilots within that total |
| `LOAD_WARM`, `LOAD_SECONDS` | Warm-up and measured seconds. With `WWQA` set, inspect `<label>.warmup.json` for each planet’s startup queue and the server’s memory use, including on failed starts. Use at least 608 measured seconds per planet and 1808 for the split soak. |
| `LOAD_RTT` | Comma-separated round-trip delays in milliseconds, assigned cyclically. Rotate the first two values between runs. |
| `LOAD_PIT` | Use 1 for a blind pit beyond the Inferno gauge. The default 12 rows allow outflow during the extended run. |
| `LOAD_BRANCHES` | Set to 1 to allow other cutters to dig under the 200 m observation shaft. Check the number of deeper cells before comparing front times. |

The Home fixture opens a five-cell mouth after warm-up. It measures depth in the original tunnel every 40 m and accounts for the inlet and shafts separately from the 90% fill volume. Inferno opens one graded trench from a natural reservoir. Check downstream velocity as well as depth. Compare each viewer individually. A browser records two animation callbacks after receiving an update as a presentation estimate. Verify the visible surface in captures as well. Socket clients measure receipt only. Report cold joins, deliberate reconnects, server and viewer hardware, and whether they shared one machine.

For separate transport trials on Linux, set `WWQA`, then run `sh tests/family-wan.sh clean 65`, followed by the same command with `jitter` and `loss`. This requires Node 24, unprivileged user and network namespaces, iproute2 with seeded netem and kernel traffic control support. Each invocation creates a private loopback network, shapes 16 protocol clients at 10 Mbit/s down and 2 Mbit/s up, and adds 50, 100 or 150 ms round trips. Jitter adds up to 20 ms per direction. The loss trial drops 1% below WebSocket. Inspect the corresponding traffic-control counters. These runs exercise TCP recovery independently of the browser runs.
