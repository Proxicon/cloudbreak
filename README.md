# Cloudbreak Ford

Cloudbreak Ford is a multiplayer exploration and engineering game. Drive a mobile fortress, fly between seven worlds, dive, reshape terrain and watch water fill the channels you cut. Play on your own PC or join other pilots on the family LAN.

See [Aegis shields and underwater bases](docs/aegis/README.md) for the planetary grid and airlock controls. Browse the [feature reference](docs/README.md) for [Moon flight and mining](docs/moon/README.md), [building a Moon outpost](docs/moon/outposts.md) and [First Oasis](#first-oasis).

## Play on a new PC

Use a current desktop Edge or Chrome with hardware acceleration enabled, a keyboard and a mouse. Windows with Edge is the tested configuration. A WebGPU-capable GPU and driver give the full ocean effects. A WebGL 2 path is available on other hardware.

| Where you want to play | How to start | Where progress lives |
| --- | --- | --- |
| With the family on the game LAN | Open the address supplied by your LAN host and [choose your pilot](#cloudbreak-multiplayer). No installation is needed. | The family server |
| On this PC | [Build and start the local game](#start-on-this-pc), then open [Cloudbreak on port 4173](http://127.0.0.1:4173/). | This copy of the game on your PC |

Both use the same multiplayer game and sign-in screen. The local launcher listens only on this PC. To meet another player, join the same LAN world. Pilots, ships, terrain and inventory stay with the server where you play.

### Start on this PC

For the first build, install [Git](https://git-scm.com/downloads) and [Node.js 24](https://nodejs.org/en/download) with npm. In a new terminal, install the pinned pnpm version if needed, then run these commands. On Windows, Command Prompt works with the commands below.

```sh
npm install --global pnpm@11.25.0
git clone https://github.com/Proxicon/cloudbreak.git
cd cloudbreak
pnpm install --frozen-lockfile
pnpm run build
pnpm start
```

Keep the terminal open and visit **[http://127.0.0.1:4173/](http://127.0.0.1:4173/)**. The browser needs the running server for sign-in, movement and saves. The first launch creates a private local world.

On Windows, double-click **Local Parent Access.cmd** in this checkout when you need to set up the local world. The launcher generates the parent passphrase once and protects it for the Windows account that started the world. Only the helper displays it, in a separate window. Copy the selected text with **Ctrl+C** and close the window. Keep it private and use it only on this PC.

For later sessions, double-click **Play Gelatin.cmd** or **Play Cloudbreak Works.cmd**. Both start the same local server in the background and open your browser. Choose **Save & exit** before stopping it with **Stop Cloudbreak Works.cmd**. For a terminal launch, use **Ctrl+C** in the server terminal instead. If port 4173 is busy, check whether Cloudbreak is already running. Windows launcher diagnostics go to `runtime/server-error.log` and `runtime/server.log`.

The initial install needs access to the package registry. All game assets and sounds needed to play are included or generated locally. Play does not require an AI model, a separate Gelatin installation, a database server or a connection to the Git host.

### Cloudbreak multiplayer

1. On a new browser, a parent opens **Manage pilots & devices**, enters the parent passphrase for that world, chooses **Approve this device**, names the device and selects **Apply**.
2. For each new player, choose **Create a pilot**. Pick a name, suit, colour and four-digit PIN, then select **Apply**. Use **Return to pilots**.
3. Select your pilot, enter your PIN and choose **Join world**. Returning players on an approved browser start here. Use **Save & exit** before switching pilots.

Click the game to look around. **Esc** releases the cursor. On foot, tap **C** to switch views, hold **C** to [choose a vehicle](#calling-a-vehicle) or press **H** to call the Kestrel. **E** boards or exits the nearby craft. Other players nearby can use **Tab → Board** and choose your ship.

Press **I** to survey, smelt and build. Follow the [first workshop guide](MINING.md) to mine a giant deposit, grow timber and share a fortified base.

### Settings and performance

Press **Comma** or click **Options** to adjust audio channels, mouse sensitivity, **Drag to look**, suit colour and engine flames. **Reduce flashes** and **Reduce camera shake** are independent. **Always run & boost** starts enabled, so hold **Shift** to slow down. Turn it off to use **Shift** for running and boost.

Start with **Balanced**. To reduce graphics costs, select **Low** under **Graphics after reload**, save and exit, then reload. **Weather quality** changes immediately. The **Sky** panel lets you change the sun, clock and wind for everyone on the planet.

The game targets 40–60 FPS. Hardware, resolution and the scene affect frame times. On Balanced, add `?resolution=full` to the game URL for one render pixel per CSS pixel, even during heavy flooding. Distant detail can still change. Remove the query to restore automatic resolution. Your saved settings stay the same.

If Gelatin WebGPU fails, add `?renderer=compat` or `?renderer=webgl` to the game URL. Both select Three.js WebGL 2 with simpler water shading. These links open [compatibility mode](http://127.0.0.1:4173/?renderer=compat) and [WebGL 2](http://127.0.0.1:4173/?renderer=webgl) on this PC.

### Take a drive

Stand on open, level ground and hold **C**. Choose the **Kudu**, **Springbok** or **Pangolin** with **←** or **→**, then press **E**. Everyone starts with all three. You can also use **Tab → Ground fleet**.

If the vehicle is in the Kestrel’s bay, the ship flies straight to you. Otherwise the Kestrel flies out for about five seconds and teleports the vehicle aboard. The camera pulls back for the tractor drop, then returns to your view. Press **X** to cancel. After pickup, the vehicle stays aboard if the drop is cancelled or blocked. The ATV keeps its own bay.

Approach the vehicle and press **E**. Use **W/S** to drive or reverse, **A/D** to steer and **Space** to brake. **K** changes the camera. Stop and use **E** to step out. For the best grip, slow down before turning on ice. Try the same ridge on Lumina and Ocean World to feel the difference in airtime. The [ground fleet guide](DRIVING.md) covers seats, calls, recovery and testing.

### Calling a vehicle

On foot, hold **C** for about half a second. Release it when the communicator opens. Use **←** or **→** to browse your Kestrel, each miner you have built and your ground fleet. Press **E** to call the selected vehicle or **Esc** to cancel. Wait for touchdown and press **E** near the ship to board. An occupied ship must be free before it can answer a call.

Build your first miner in Meridian’s shipyard. An unavailable miner stays locked in the picker until you build one. Each ship keeps its own ore, relics and upgrades.

### First flight

- Call the Kestrel with **H**, board with **E** and hold **Space** through fan spin-up. Fly with **WASD**, climb with **Space**, descend with **Q** and change cameras with **K**.
- **F** toggles cruise. Steer with the mouse and roll with **Z/C** above 18 m. During assisted Moon or Home travel, the mouse looks around while the ship stays on course. Press **F** to hover. While cutting or collecting, **W/S** stay level so you can look down to mine. See [orbital mining](MINING.md#fly-a-mining-run) for collection ranges.
- Left click fires, right click drops ordnance and **B** toggles surface or seabed detonation. **H** opens cargo and **X** picks up a highlighted vehicle.
- Above 1,500 m, choose **Tab → Dock** for Meridian or press **T** to travel. If the carrier is away, choose **Summon** first. See the [fleet and fortress guide](MERIDIAN.md), [water and diving guide](WATERWORLD.md) and [audio guide](AUDIO.md).

A free Kestrel jump ends in a hover 18.6 km above the destination. Press **V** to descend, or press it again to cancel and hover. The ship brakes over the last 1,500 m above the landing site. A Kestrel aboard Meridian stays in its berth.

### Visiting an asteroid

- Press **V** within 900 m of a giant asteroid to land. The Kestrel can descend vertically over clear, level rock. Otherwise it looks for a nearby clearing with room for both wings and checks the route around the ridges. Press **V** again to abort. Leave the field before requesting a planetary landing.
- Press **L** to illuminate rock ahead of your ship.
- **W/S** fly along your view in a jetpack. **A/D** strafe, **Space/Q** control height. Approach any exposed asteroid face to plant your boots. Walk around the surface or press **J** to push off. You can also touch down on Meridian’s exterior roof.
- Hold **C**, choose the Kestrel with the arrow keys and press **E**. It lands beside you on level rock or hovers within boarding distance in open space. Use **E** to board an orbital pickup.
- Use **4** on foot to drill a 4 m cell. Hold to keep boring, then step or fly into the opening. Cavern crystals still use a single extraction lock. The limit is 512 drilled cells per body. The field regenerates after pilots and ships leave the area.
- Keep firing plasma to split an unoccupied giant into five medium rocks. A medium rock splits into four small ones. Each is solid and mineable. Exposed ore and loose pieces can still be collected separately.

### Fly to the Moon

From Home, look for two bright crater rims on the Moon. Aiming at it displays the distance, even on foot. In either the Kestrel or the miner, use **Space** to lift off, point at the Moon and press **F**. If you are already cruising, center the Moon for a second. Clear your mining lock and any rock in the way first.

The crossing takes about a minute **after the last asteroids**. The climb and braking take extra time. Press **F** to hover midway. Aim at either world and press **F** again to resume or turn back. The ship hands control back 1.5 km above the crater floor or your chosen beacon. Use **V** to land, then **E** to explore. Start a [lunar workshop](docs/moon/outposts.md) with four stone. For the next trip, choose a destination under **I → Outpost**.

Select **4**. Hold on bare rock to excavate, or click an exposed deposit to extract it. Click again to stop. The Kestrel works one face at a time. The miner can work four visible faces independently. Ship tools fill that hull’s hold and hand tools fill your pack. Violet ilmenite refines into titanium at one ingot per unit. At Meridian, the shipyard spends ingots first, then paired ordinary ore, then ilmenite. Docking alone spends nothing.

Excavations and partly worked seams persist. After 20 minutes of game time, a depleted deposit can be replaced in untouched ground elsewhere. Solar lighting and the mineral timers are independent. Family pilots share their Moon and can work there while others stay at Home.

To return, lift off, aim at Home and press **F**. On the far side, follow the bearing cue until the marker is centered. Guidance flies around the Moon and stops just outside Home’s belt. Hold **C** and select a ship with **←**, **→** and **E**. A blocked pickup leaves it waiting outside the belt.

## A flight through the Riverlands

Take the Kestrel north along the river towards Beacon Reservoir. Look for reed beds at shallow bends and lilies near the reservoir margins. Follow the woods towards open ground, then descend over the flowers. At low hover the six lift jets bend the grass outwards. Fly on to leave a trail for about thirteen seconds. A jetpack leaves a smaller trace for about four seconds and walking parts the stems briefly.

Weather moves across each planet with game time. Fly towards a dark cloud bank to find a local shower, climb through it, then return to the ground to see wet surfaces dry. Strong gusts give manual flight a gentle lateral drift. Walking and landing assist stay steady. Above the fields the renderer gradually trades individual blades for canopy, ground colour and clouds. The saved quality setting stays in place.

On Ember, fly low along the edge of a strong dust storm. Watch for sheets of grit skimming the ground and a narrow dust devil carrying grains upward. Pilots can cross the column without an extra push. Two pilots can follow the same moving column from opposite sides of the storm.

During a thunderstorm, watch for a faint trail descending from a cloud. The return lights the ground, nearby vehicles and structures. Repeat flashes follow the same forks, with one thunderclap arriving after a distance-dependent delay. **Reduce flashes** hides the lightning and its illumination while preserving the sound. Low weather keeps the main forks and contact light. Medium and High add finer branches and light from the lower channel.

Look for ochre spires on Ember, blue moraine under snow on Frostfall, violet slopes on Lumina, basalt in the ash on Inferno, flowering arches on Verdara and reef gardens in Ocean World's shallows. The existing seed and your edits determine what grows. Temporary grass movement fades locally.

## Fire and night driving

Fire a weapon into dry grass to see flames spread about one to two metres. Taller grass supports higher flames. A normal patch burns for three seconds after the last hit. Sol and Nova’s Flame Arc holds a concentrated burn for nine seconds. A large explosion can also light surviving grass around the rim. Bare earth burns locally, rock sparks and ice steams. Rising water puts fires out.

Walking or driving through a fire is harmless. Grass and ground colour recover over about a minute and a half. Pilots who join a running world see the remaining fire and scorch marks. A server restart clears these effects. Terrain changes from the weapon itself persist.

Press **L** while driving to cycle through low beams, low beams with a wide roof flood and lights off. In the dark or under cover, automatic low beams start you one press away from the flood. Dim red tail lights follow the headlights. Braking lights the rear lamps even in daylight. White lights show reverse. See [driving controls](DRIVING.md) and [sound checks](AUDIO.md).

See [the fire simulation and renderer](FIRE.md) for tuning, timing and verification.

### Heavy EVA suits

Atlas has broad shoulder guards and Lyra has a fitted shell. Change your armour colour in **Options** to repaint the shoulders, forearms, shin guards and jetpack housings. Exhaust colour remains independent. **J** switches between walking and flying in the same suit.

Press **L** on foot to light the ground with both helmet lamps. Two nearby pilots can light your path at the same time. The light they cast fades from 24 to 42 metres, leaving their lamps visible.

### First Oasis

Open **I → First Oasis** to track a grove on any of the seven planets or the Moon. Track your own objectives or join another pilot. The crew can split up to bring water, collect roots and build a reservoir. Pin a step for a reminder. The equipment bar has seven slots. Drag a tool or root to a slot, or select it and press a number. Each pilot's layouts are saved in that browser by seat.

1. **Make a basin.** Hold the excavator key (default **4**) and choose **Ground**. Left click to dig. Hold right click against an inside face to fill a hole or seal a breach. Repairs up to the natural surface are free. Raising a bank beyond that costs one Stone per pulse from your pack. Keep the outlet clear when sealing flooded passages. In Drag to look mode use **P** for the primary action and right click for the secondary action.
2. **Bring water.** A Kestrel takes 5,000 L and a Miner takes 15,000 L. For an extra 50,000 L visit Meridian, open **I → Build → Shipyard** and spend 10 iron, 6 copper and 2 titanium ingots. Follow the rack lights, reverse into position and press **E** to couple one tanker. Hover over water and select **Water** from the excavator menu. The half-metre pipe reaches 100 m. Use **K** to inspect the tip. Hold left click to fill the tanker first, then the ship.
3. **Fill the pond.** Retract the pipe and pilot the loaded ship to the basin. Lower the pipe again. Hold right click to empty the ship. Release and press again to pour from the tanker. Water must remain in the new pool to count. On dry level ground use **Tab → Detach tanker** for shared storage. The rear outlet can feed a low channel and closes when blocked, empty or submerged. Reopen it manually. Remote recalls cannot deliver water across worlds.
4. **Plant.** Cut down a tree and uproot the remaining stump. Choose its species under **I → Personal pack → Roots**. A successful planting uses one root. Hold **E** by open water or a parked tanker's tap for up to 250 L. On foot in Water mode, hold right click to spray. The growing roots under the spray divide the water equally. A full pack grows one fresh root halfway. A second pack brings it to maturity.
5. **Keep it growing.** Place roots within 8 m of exposed water and up to 2 m above it, with a low path to the water. A planted tree or harvested stump draws 500 L over one hour. A mature tree needs moisture but stops consuming water. Five new trees take 2,500 L. Irrigation continues while the server runs. Watch for fading grass and thinning crowns. After 46 dry hours the last two rescue hours count only while the planter or a member of that crew is online. Restore water before the tree dies. Dead trees stay dead.

### Weapons and excavation

Aim **4** at a tree, boulder, loose stone or mineral deposit and click once. The beam stays attached through the cut, including a falling slab and reachable sections of the same deposit. Click again to cancel. The highlight shows what the excavator will collect. Plain stones and boulders also yield material.

With mouse control active, scroll through the highlighted equipment bar. By default, **1–3** select the weapons shown for your seat and **4** selects the excavator. Aim the crosshair at nearby rock, including the floor or ceiling of an existing tunnel. Click for one cut or hold and sweep the beam. You can stand still, look straight down to dig a shaft, or aim gently down and walk to carve a ramp. The Kestrel opens a wide tunnel. Step out and use the smaller hand cutter for a walkway. Vehicle speed is regulated near a working face. Release to stop. Choose a weapon again for normal explosive shots.

Use **Tab** for actions, including **Navigation → Portal A/B**. Cutters cannot remove protected ground or bypass travel rules. A submarine still requires water, a boat needs a navigable channel and a train needs rails. Use **L** underwater to inspect the walls. Light fades with depth.

### Family caverns and Frostfall

- Tap **4** aboard a fortress to cycle through four excavation pods. Press **6** on foot or in a jetpack to mount crafted Helios floodlights. See the [gallery controls and recipe](MINING.md#lighting-and-excavating-a-gallery).
- Use **J** for the jetpack and **Space/Q** for height. Personal shots cut a small passage. Wing guns and heavy artillery open larger galleries. Protected pads and tracks remain intact.
- In Bubble, tunnel under a roof from a flooded passage and aim the excavator upward. Newly cut space above the submerged approach traps air. Surface and use **E** beside a dry ledge. Breaking through the roof vents the pocket and lets the water rise. With enough sky clearance, use **C** from Bubble for retrieval or **H** on foot to call the Kestrel.
- Use **K** in a vehicle for the cockpit. Bubble shows depth below the local surface and distance to the floor. Ground vehicles show bank and the number of wheels in contact.
- Approach a cut tree slowly to climb over the stump. Each wheel follows the cut surface independently. Uprooting it removes that support. Tyres also part the grass, which springs back in about two and a half seconds.
- On foot, follow the **E** prompt to use a workbench, crate, door or lift, pick up a relic or board. Choose **4** and click a highlighted resource once to harvest it. Click again to cancel. The [field kit guide](MINING.md) covers wood grades, fine placement and access rights.
- Check wing clearance before flying underground. Use **L** for light under rock cover.
- On Frostfall, fire at the tall ice front. The shelf fractures first, then towers tip, split and send out a wave. Returning crews see the surviving floes.

See the [family controls and regression checklist](MULTIPLAYER.md) for the bays, diving, suits, fortress, Meridian, guards and saves.

## Saves and updates

The server checkpoints the world and each pilot’s progress. Check the age of the last checkpoint on the HUD and choose **Save & exit** before leaving. The simulation keeps running while the server is up, even when everyone has left. When Home Fleet announces an update, everyone should save and exit so the server can switch versions.

The local world and its protected access data live in `.cloudbreak/local-4173/` inside this checkout. Keep that directory private. A new clone starts a separate world. Rebuilding in the same checkout keeps your local world. The LAN world has its own storage and backups. See the [server and recovery guide](operations/README.md) before maintenance.

Graphics and audio preferences stay with your browser profile and site. A new profile or clearing site data may require device approval again. Keep using **127.0.0.1 on port 4173** for local play. Older `/gelatin/index.html` bookmarks redirect to the same game. Previous browser playgrounds remain untouched and separate from multiplayer progress.

To update an unmodified checkout, save, close the game, stop the server and run these commands from the repository root.

```sh
git switch main
git pull --ff-only
pnpm install --frozen-lockfile
pnpm run build
pnpm start

## Development

Read [AGENTS.md](AGENTS.md) before making changes. Use a clean checkout for release checks and disposable worlds and browser profiles for rehearsals. See the [Gelatin integration audit](GELATIN.md) for the renderer and simulation boundaries, the 40-recipe review and the offline checks in `pnpm run audit:gelatin`.

| Command | Purpose |
| --- | --- |
| `pnpm run typecheck` | Check TypeScript without emitting files. |
| `pnpm run build` | Type-check and build the web client in `dist/` and the multiplayer server in `dist-server/`. |
| `pnpm start` | Run the built game on 127.0.0.1:4173. |
| `pnpm dev` | Rebuild and start the same local world on port 4173. |
| `pnpm run preview` | Start the existing build on the same port and world. |
| `pnpm test` | Exercise ice geometry, impacts and driving in Node. |
| `pnpm run test:family` | Run the multiplayer simulation and server tests. |
| `node tests/family-browser.mjs` | Exercise the built game with disposable pilots. |
| `pnpm run test:smoke` | With `pnpm start` running in another terminal, check the installed launcher, redirects, audio and a disposable join through to rendered frames. |

The smoke test reads the running build and starts its own temporary server for approval, pilot creation and gameplay. For a fully disposable run, set `CLOUDBREAK_QA_PORT` to the same unused port in both terminals before starting the server and smoke test. The smoke test uses installed Edge on Windows. Elsewhere run `pnpm exec playwright install chromium` first. Override `BROWSER_CHANNEL` with `chromium` or `msedge` if needed.

The web client needs the matching built server. See the [dedicated server and deployment guide](operations/README.md) for hosting and [development controls](DEVELOPMENT.md) for the test console and live performance display.

### Multiplayer checks

- After building, run `node tests/family-flood-perf.mjs single` with `WWQA` set to a fresh evidence folder. This exercises overlapping cuts and floodwater with one rendering pilot and one network pilot. Repeat with `dual` for two rendering clients on one GPU, `beam` for a held excavator or `twin` and `twin-dual` for two active excavators at 1920×1080. Compare matching modes, viewport, backend, frame gaps, submission rate and water progression.
- Run `node tests/living-landscapes.mjs`, `node --test tests/planet-effects.test.mjs tests/lightning.test.mjs` and `node tests/deep-spill.mjs` for vegetation, weather and deep flood checks.
- For decorative rocks, run `node tests/rock-contact.mjs` and `node tests/field.mjs` to check mesh contact and excavated terrain. Run `node tests/family-rocks.mjs` after a build to check support through digging and reconnect with two disposable pilots. Set `FAMILY_EVIDENCE` to a new folder to retain captures.
- Run `node tests/family-dust.mjs` after building for the two-pilot approach, late join, wind toggle and planet return. It starts a disposable family server. Set `FAMILY_RENDERER` to select a renderer and `FAMILY_EVIDENCE` for captures. For a baseline, point `FAMILY_DIST` at the older build’s `dist` beside its matching `dist-server` and set `BASELINE=1`.
- Run `node tests/family-lamps.mjs` in addition to the family suite. The test uses a temporary world, measures three pilots on a moving deck and in an excavated chamber, and checks lamp and exhaust alignment. Set `FAMILY_EVIDENCE` to a fresh directory for screenshots and timings, or set `FAMILY_BASE` to an earlier built checkout for comparison.
- Run `node --test tests/lunar-surface.test.mjs tests/family-lunar.test.mjs tests/family-moon-mining.test.mjs` and `node tests/family-lunar-browser.mjs --sound-check` for lunar travel, mining, audio, reconnect and recall. For a separate performance run set `LUNAR_SOAK=3`, choose a backend with `FAMILY_RENDERER` and run `node tests/family-lunar-browser.mjs`. Pass `miner` for the mining ship. Set `LUNAR_REALTIME=1` to include the full crossing or `LUNAR_FAR=1` to stage the last return beyond the horizon.

### Grass transitions

Cloudbreak draws a whole tuft per instance. Each tuft changes shape over the last 6 m and 9 m before its two detail switches. The first change leaves 26 blades and the second leaves 10. Shape, colour and normals reach the next mesh before the switch. Automatic adjustments move both distances together. Critical slowdowns can request immediate relief. The controls affect presentation only.

Run `node --test tests/grass-reference.mjs` for the [worked reference cases](https://blueprintbin.com/grass-rendering--maxliebscher-weedsjs). The game keeps its own terrain, distances and planting pattern. Run `node tests/living-landscapes.mjs` and `node tests/pacing.mjs` to check the actual game logic.

Use `node tests/family-grass.mjs` with `FAMILY_EVIDENCE`, `FAMILY_RENDERER` and `FAMILY_QUALITY` for a temporary multiplayer world. This checks detail changes under simulated pressure. Use real frame timings for throughput comparisons.

### Source map

- `crew.html`, `src/crew.js`, `src/crew-view.js` and `src/explorer.ts` provide the interface, controls, world view and local effects. Terrain and globe geometry use browser workers.
- Three.js 0.187.0 provides scene geometry, transforms and the fallback renderer. Gelatin 1.9.0 handles WebGPU through `src/gelatin.js`, `src/river-pass.js` and WGSL shaders. WateryJS 0.8.4 source is pinned in `vendor/wateryjs/`.
- `server/index.mjs` serves the web client and WebSocket endpoint. `server/game.mjs`, `server/land.mjs` and `server/storage.mjs` own the simulation, terrain, flooding and checkpoints. `runtime/server.mjs` runs the same built server on loopback and handles local setup, health and shutdown.
- Web Audio plays cues from the edited Ogg clips under `public/audio/phase-7/`. The Vite build copies these and the runtime notices. Keep the [third-party notices](THIRD-PARTY-NOTICES.txt) with releases. Review [audio production notes](AUDIO.md) and the notices before redistributing assets.

### Contributing

Start from current `dev` and use a short-lived branch such as `feature/ship-camera` or `fix/shore-foam`. Commit focused changes, push the branch and open a pull request against `dev` with test results, visual evidence when relevant and any save compatibility notes. Keep private planning, credentials, personal saves, local tools and built output out of Git. Release with a reviewed pull request from `dev` to protected `main`. GitHub pushes do not deploy to a private game server.

## Licensing

The imported Cloudbreak game retains its [MIT license](LICENSE-MIT). The [Apache 2.0 license](LICENSE) from this GitHub repository’s initial commit is preserved. See [third-party notices](THIRD-PARTY-NOTICES.txt) and the license files under vendor and public for incorporated components.
