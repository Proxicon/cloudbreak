# Cloudbreak Ford

Cloudbreak is a solo and family multiplayer exploration and engineering game. Drive a mobile fortress, fly between seven worlds, dive, reshape terrain and watch water fill the channels you cut. **Beacon Falls** is the current Gelatin edition. The game lives at the root of this repository. The title still says *Cloudbreak Ford*.

Press **I** to survey, smelt and build. Follow the [first workshop guide](MINING.md) to mine a giant deposit, grow timber and share a fortified base.

## Fire and night driving

Fire a weapon into dry grass to see flames spread about one to two metres. Taller grass supports higher flames. A normal patch burns for three seconds after the last hit. Sol and Nova’s Flame Arc holds a concentrated burn for nine seconds. A large explosion can also light surviving grass around the rim. Bare earth burns locally, rock sparks and ice steams. Rising water puts fires out.

Walking or driving through a fire is harmless. Grass and ground colour recover over about a minute and a half. Pilots who join a running family world see the remaining fire and scorch marks. These effects clear on server restart or solo reload. The terrain changes from the weapon itself still save.

Ground vehicles turn their lights on in the dark and under cover. Press **L** while driving to override them for this drive. Dim red tail lights follow the headlights. Braking lights the rear lamps even in daylight. White lights show reverse. See [driving controls](DRIVING.md) and [sound checks](AUDIO.md).

See [the fire simulation and renderer](FIRE.md) for tuning, timing and verification.

## Play on a new PC

Use a current desktop Edge or Chrome with hardware acceleration enabled, a keyboard and a mouse. Windows with Edge is the tested configuration. A WebGPU-capable GPU and driver give the full ocean effects. A WebGL 2 path is available on other hardware.

For the first build, install [Git](https://git-scm.com/downloads) and [Node.js 24](https://nodejs.org/en/download) with npm. Use an account with read access to this private repository. In a new terminal, install the pinned pnpm version if needed, then run these commands. On Windows, Command Prompt works with the commands below.

```sh
npm install --global pnpm@11.25.0
git clone https://github.com/Proxicon/cloudbreak.git
cd cloudbreak
pnpm install --frozen-lockfile
pnpm run build
pnpm start
```

Open **[http://127.0.0.1:4173/](http://127.0.0.1:4173/)** and wait for the valley to load. Click the primary button to play and enable sound. Keep the terminal open. Close the tab after **Saved** appears and press **Ctrl+C** in the terminal to stop the server. Directly opening the HTML file will not load the game correctly.

After building once, use `pnpm start` again or double-click **Play Gelatin.cmd** on Windows. **Play Cloudbreak Works.cmd** is an alias. Both launch the same game in the browser. Use **Stop Cloudbreak Works.cmd** to stop the background launcher. If port 4173 is busy, stop the previous Cloudbreak server first. Launcher diagnostics go to `runtime/server-error.log` and `runtime/server.log`.

The initial install needs access to the package registry. All game assets and sounds needed to play are included or generated locally. Play does not require an AI model, a separate Gelatin installation, a database server or a connection to the Git host.

### Take a drive

Stand on open, level ground and hold **C**. Choose the **Kudu**, **Springbok** or **Pangolin** with **←** or **→**, then press **E**. Everyone starts with all three. You can also use **Tab → Ground fleet**. In solo, **G** opens that page from the fleet book.

If the vehicle is in the Kestrel’s bay, the ship flies straight to you. Otherwise the Kestrel flies out for about five seconds and teleports the vehicle aboard. The camera pulls back for the tractor drop, then returns to your view. Press **X** to cancel. After pickup, the vehicle stays aboard if the drop is cancelled or blocked. The ATV keeps its own bay.

Approach the vehicle and press **E**. Use **W/S** to drive or reverse, **A/D** to steer and **Space** to brake. **K** changes the camera. Stop and use **E** to step out. For the best grip, slow down before turning on ice. Try the same ridge on Lumina and Ocean World to feel the difference in airtime. The [ground fleet guide](DRIVING.md) covers seats, calls, recovery and testing.

### Calling a vehicle

On foot in either mode, hold **C** for about half a second. Release it when the communicator opens. Use **←** or **→** to browse your Kestrel, each miner you have built and your ground fleet. **E** presses the displayed logo and calls the selected vehicle. **Esc** closes the communicator. Press **E** again near the ship after it lands to board.

Build your first miner in Meridian’s shipyard. An unavailable miner stays locked in the picker until you build one. Each ship keeps its own ore, relics and upgrades. Solo play has one deployed ship and shared vehicle bays. Switching hulls returns the previous ship to reserve. If you left the active ship on the Moon, bring it back to Home first.

A short tap of **C** still switches views in family play or calls the active ship in solo play. In family play, **H** on foot calls the Kestrel directly. Vehicle controls for retrieval and rolls are unchanged.

### First flight

- Choose **Fly to the falls** or open the [practice flight with saving off](http://127.0.0.1:4173/?falls). Follow the rivers to Beacon Reservoir.
- **Y** boards the ship. Fly with **WASD**, climb with **Space**, descend with **Q**, boost with **Shift**, change cruise mode with **F** and land with **V**.
- In hover, **W/S** fly along the sight in either camera view and **A/D** strafe. While cutting or collecting, **W/S** stay level so you can look down to mine. Use **K** to change views. See [orbital mining](MINING.md#fly-a-mining-run) for collection ranges.
- Hold the left mouse button to fire. A short right click drops ordnance. **B** selects surface or seabed detonation. Try opening a bank or breaking an ice front on Frostfall.
- At 1,500 m, press **T** for the chart. **1** selects Home and **7** selects Ocean World. See the [fleet and fortress guide](MERIDIAN.md), [water and diving guide](WATERWORLD.md) and [audio guide](AUDIO.md).

Start on **Balanced**. If the default Gelatin renderer fails, try [compatibility mode](http://127.0.0.1:4173/?renderer=compat) or [WebGL 2](http://127.0.0.1:4173/?renderer=webgl). These use simpler water shading. The 40–60 FPS target depends on resolution, hardware and scene.

For a fixed-size picture on Balanced, add `?resolution=full` to the solo or multiplayer URL. The game keeps one render pixel per CSS pixel even during heavy flooding. Distant detail can still change. Remove the query to restore automatic resolution. Your saved settings stay the same.

### Fly to the Moon

From Home, look for two bright crater rims on the Moon. Aiming at it displays the distance, even on foot. In either the Kestrel or the miner, use **Space** to lift off, point at the Moon and press **F**. If you are already cruising, center the Moon for a second. Clear your mining lock and any rock in the way first.

The crossing takes about a minute **after the last asteroids**. The climb and braking take extra time. Press **F** to hover midway. Aim at either world and press **F** again to resume or turn back. The ship hands control back 1.5 km above the crater floor. Use **V** to land, then **E** to explore.

Select **4**. Hold on bare rock to excavate, or click an exposed deposit to extract it. Click again to stop. The Kestrel works one face at a time. The miner can work four visible faces independently. Ship tools fill that hull’s hold and hand tools fill your pack. Violet ilmenite refines into titanium at one ingot per unit. At Meridian, the shipyard spends ingots first, then paired ordinary ore, then ilmenite. Docking alone spends nothing.

Excavations and partly worked seams persist. After 20 minutes of game time, a depleted deposit can be replaced in untouched ground elsewhere. Solar lighting and the mineral timers are independent. Family pilots share their Moon and can work there while others stay at Home.

To return, lift off, aim at Home and press **F**. On the far side, follow the bearing cue until the marker is centered. Guidance flies around the Moon and stops just outside Home’s belt. **Y** can rescue a stranded solo explorer to Home. Press **C** at Home in solo to recall an unoccupied ship with its hold intact. Family pilots can hold **C** and select a ship with **←**, **→** and **E**. A blocked pickup leaves it waiting outside the belt. The seven warp destinations stay unchanged.

Keep a pre-trip export for downgrades. Versions before lunar travel may reject the new location or inventory. Use disposable profiles and worlds for testing. Run `node tests/solo-lunar.mjs`, `node --test tests/lunar-surface.test.mjs tests/family-lunar.test.mjs tests/family-moon-mining.test.mjs` and the browser checks in `tests/lunar-render.mjs`, `tests/family-lunar-browser.mjs` and `tests/moon-mining-browser.mjs`. Set `GAME` to the staged index URL and `WWQA` to a fresh evidence folder. Use `FULL=1` and `ORBIT_RENDERER=native` with `node tests/lunar-render.mjs return` to fly from the starting point without position or time skips.

For the complete solo mining trip, run `node tests/solo-lunar-journey.mjs`. This uses the controls to launch, mine a natural deposit, deliver titanium at Meridian, save and continue. Run it again with `--cockpit` for the mixer and speed gauge. The family equivalent for audio, reconnect and recall is `node tests/family-lunar-browser.mjs --sound-check`. It starts a disposable family server.

For frame times and resource use, set `LUNAR_SOAK=3` and run `node tests/lunar-render.mjs` or `node tests/family-lunar-browser.mjs`. Select the backend with `ORBIT_RENDERER` or `FAMILY_RENDERER` respectively. Pass `miner` to use the mining ship. Each check starts at the outer belt and skips the middle of each crossing unless `LUNAR_REALTIME=1` is set. `LUNAR_FAR=1` stages the last return beyond the lunar horizon. Compare the same flight stages across trips in the resulting JSON. Use a separate `LUNAR_PROGRAMS=1` pass to diagnose first-use WebGL shader delays. Clear the soak settings before recording sound.

Check all three solo renderers separately. `native` uses Gelatin WebGPU. `compat` selects the Three.js WebGL backend that solo tries if WebGPU is unavailable. `webgl` selects Three.js WebGLRenderer directly. Family uses WebGLRenderer for both fallback settings. The two Three.js paths prepare their flight shaders differently. Let the loading screen finish before timing the first crossing. To check the body switch, compare the first `approach` and `return` frames with the rest of the flight in the `gaps` list. A slow frame while cruising can have a different cause.

## A flight through the Riverlands

Take the Kestrel north along the river towards Beacon Reservoir. Look for reed beds at shallow bends and lilies near the reservoir margins. Follow the woods towards open ground, then descend over the flowers. At low hover the six lift jets bend the grass outwards. Fly on to leave a trail for about thirteen seconds. A jetpack leaves a smaller trace for about four seconds and walking parts the stems briefly.

Weather moves across each planet with game time. Fly towards a dark cloud bank to find a local shower, climb through it, then return to the ground to see wet surfaces dry. Strong gusts give manual flight a gentle lateral drift. Walking and landing assist stay steady. Above the fields the renderer gradually trades individual blades for canopy, ground colour and clouds. The saved quality setting stays in place.

On Ember, fly low along the edge of a strong dust storm. Watch for sheets of grit skimming the ground and a narrow dust devil carrying grains upward. Pilots can cross the column without an extra push. In family play, two pilots can follow the same moving column from opposite sides of the storm.

During a thunderstorm, watch for a faint trail descending from a cloud. The return lights the ground, nearby vehicles and structures. Repeat flashes follow the same forks, with one thunderclap arriving after a distance-dependent delay. **Reduce flashes** hides the lightning and its illumination while preserving the sound. Low weather keeps the main forks and contact light. Medium and High add finer branches and light from the lower channel.

Look for ochre spires on Ember, blue moraine under snow on Frostfall, violet slopes on Lumina, basalt in the ash on Inferno, flowering arches on Verdara and reef gardens in Ocean World's shallows. The existing seed and your edits determine what grows. Old saves start the weather clock on first load. Terrain, inventory and clearings carry over. Temporary grass movement fades locally.

## Saves and updates

Playgrounds are stored in the browser's IndexedDB. Preferences are local to that browser profile and origin. Keep using **127.0.0.1 on port 4173** in the same profile. Older `/gelatin/index.html` bookmarks redirect to the game here. Use one game tab at a time.

A fresh clone starts with a separate playground. To transfer progress, use **Settings → Export playground**, copy that JSON file separately, then choose **Settings → Import playground** on the second PC. Back up any existing playground before importing. Treat exports as private. The optional original 5.2 player is available only on installations with a local archive.

To update an unmodified checkout, save, close the game, stop the server and run these commands from the repository root.

```sh
git switch main
git pull --ff-only
pnpm install --frozen-lockfile
pnpm run build
pnpm start
```

### Family caverns and Frostfall

- Tap **4** aboard a fortress to cycle through four excavation pods. Press **6** on foot or in a jetpack to mount crafted Helios floodlights. See the [gallery controls and recipe](MINING.md#lighting-and-excavating-a-gallery).

- Use **J** for the jetpack, **Space** and **Q** for height and **Shift** for boost. Personal shots cut a small passage. Wing guns and heavy artillery open larger galleries. Protected pads and tracks remain intact.
- In Bubble, tunnel under a roof from a flooded passage and aim the excavator upward. Newly cut space above the submerged approach traps air. Surface and use **E** beside a dry ledge. Breaking through the roof vents the pocket and lets the water rise. With enough sky clearance, use **C** from Bubble for retrieval or **H** on foot to call the Kestrel.
- Use **K** in a vehicle for the cockpit. Bubble shows depth below the local surface and distance to the floor. Ground vehicles show bank and the number of wheels in contact.
- Approach a cut tree slowly to climb over the stump. Each wheel follows the cut surface independently. Uprooting it removes that support. Tyres also part the grass, which springs back in about two and a half seconds.
- On foot, follow the **E** prompt to use a workbench, crate, door or lift, pick up a relic or board. Choose **4** and click a highlighted resource once to harvest it. Click again to cancel. The [field kit guide](MINING.md) covers wood grades, fine placement and access rights. See [development controls](DEVELOPMENT.md) for the test console and live performance display.
- Check wing clearance before pressing **L** underground. **E** dismounts, **Space** lifts straight up and **K** switches the camera. The ship and explorer lights come on under rock cover.
- On Frostfall, fire at the tall ice front. The shelf fractures first, then towers tip, split and send out a wave. Returning crews see the surviving floes.
- When an update is queued, use **Save & exit**. The server waits for everyone to leave before it switches versions.

## Development

See the [Gelatin integration audit](GELATIN.md) for the renderer and simulation boundaries, the 40-recipe review and the offline checks in `pnpm run audit:gelatin`.

Use `node tests/living-landscapes.mjs` and `node --test tests/planet-effects.test.mjs` for field and weather checks. For a staged Edge run set `GAME` to the local index URL and `WWQA` to a new capture folder. Run `node tests/landscapes.cjs native balanced` with `PLANETS=1` for the extended route. Set `MATRIX=1` for the short pass and repeat for native, compat and webgl on each preset. Use `node tests/weather-save.cjs` with `PREVIOUS_DIST` pointing at the prior build to rehearse a rollback in a disposable profile.

For decorative rocks, run `node tests/rock-contact.mjs` and `node tests/field.mjs` to check mesh contact and excavated terrain. Run `node tests/family-rocks.mjs` after a build to check support through digging and reconnect with two disposable pilots. Set `FAMILY_EVIDENCE` to a new folder to retain captures.

To compare rendered placement, run `node tests/rock-screen.cjs native` with `GAME` pointing at the previous build, `WWQA` set to an empty folder and `ROCK_BASELINE=1`. Unset `ROCK_BASELINE`, set `ROCK_REFERENCE` to that folder, point `GAME` and `WWQA` at the new build and a fresh folder, and repeat. The survey counts gaps over 1 mm where the whole mesh fits a single terrain triangle and its scale exceeds 0.03. Near, play and far captures use the live camera. The diagnostic close-up replays the recorded far transform to make small gaps visible.

Run `node --test tests/lightning.test.mjs` for the channel and timing checks. With the same Edge setup, run `node tests/lightning-browser.cjs native` and repeat with `compat` and `webgl`. Set `MATRIX=1` to cover all graphics and weather choices. Use a separate `WWQA` folder and `BASELINE=1` when capturing the old build. The test holds the first Home strike on seed 2841 at fixed offsets from contact, including the leader at −58 ms and the first repeat at +200 ms. Compare the recorded backend, camera and resolution scale before pairing images.

For the Ember replay, set `GAME` to the staged solo index URL, `WWQA` to an empty capture folder and `EMBER_SAVE` to a new temporary JSON path. Run `node tests/ember-dust.cjs native balanced`. The first run creates an Ember visit on seed −2001. Reuse that file with a fresh capture directory for each build. Run the same test script against the old build with `BASELINE=1`. Unset it for the candidate. Compare the same views at weather time 120 s and the calm control at 330 s. Use `FILM=1` to record the timed pass and mixer output, or `MATRIX=1` for all presets on each of `native`, `compat` and `webgl`.

Run `node tests/family-dust.mjs` after building for the two-pilot approach, late join, wind toggle and planet return. It starts a disposable family server. Set `FAMILY_RENDERER` to select a renderer and `FAMILY_EVIDENCE` for captures. For a baseline, point `FAMILY_DIST` at the older build’s `dist` beside its matching `dist-server` and set `BASELINE=1`.

With the same environment, `node tests/field-flight.cjs` measures bending in the rendered grass and `node tests/landscape-return.cjs` records three Verdara and Home round trips. Use `node tests/deep-spill.mjs` to step the 185 m and 2,080 m cuts. With `GAME` and `WWQA` set, it also loads the solver checkpoint in Edge to inspect the spill from 111 m. To investigate a slow valley replay, enable `PROFILE_OVERLAP=1` alongside `STRESS_VALLEY=1` in a separate run so CPU profiling stays out of matched timings.

### Grass transitions

Cloudbreak draws a whole tuft per instance. Each tuft changes shape over the last 6 m and 9 m before its two detail switches. The first change leaves 26 blades and the second leaves 10. Shape, colour and normals reach the next mesh before the switch. Automatic adjustments move both distances together. Critical slowdowns can request immediate relief. The controls affect presentation only.

Run `node --test tests/grass-reference.mjs` for the [worked reference cases](https://blueprintbin.com/grass-rendering--maxliebscher-weedsjs). The game keeps its own terrain, distances and planting pattern. Run `node tests/living-landscapes.mjs` and `node tests/pacing.mjs` to check the actual game logic.

For each build set `GAME` to the staged index URL and use a fresh `WWQA` directory per run. Set `GRASS_ROOT=675.1361083984375,-775.3858032226562` and `GRASS_RISE=0.3` for the same meadow route on seed 2841.

- Run `node tests/grass-transitions.cjs native balanced timing` on the ordinary production build. Use `motion` in a separate run for the clip. Repeat for `compat` and `webgl` as needed. Check the actual backend, resolution and pacing in each report.
- Run `node tests/grass-pressure.cjs native` to replay controlled frame intervals at a fixed camera. Use `node tests/family-grass.mjs` with `FAMILY_EVIDENCE`, `FAMILY_RENDERER` and `FAMILY_QUALITY` for a temporary family world. These checks simulate pressure and cannot measure throughput.
- For a pixel comparison, use the same script from the feature checkout in each source directory. Run `node tests/grass-transitions.cjs build` with the script path adjusted for older revisions. Serve `dist-grass-qa` separately with `pnpm exec vite preview --outDir dist-grass-qa --host 127.0.0.1 --port 4190 --strictPort`. Set `GAME` to that index, `GRASS_CONTROL=1`, `GRASS_DETAIL=light` and `GRASS_STEP=0.5`. Run `node tests/grass-transitions.cjs native balanced capture` to compare the same view with one tuft shown and hidden. The paired Edge crops end in `-shown.png` and `-hidden.png`. Keep diagnostic builds out of releases and unset the controls before measuring performance.

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Run Vite with live updates on 127.0.0.1:5173 with separate browser storage. |
| `pnpm run typecheck` | Check TypeScript without emitting files. |
| `pnpm test` | Exercise ice geometry, impacts, travel and save logic in Node. |
| `pnpm run build` | Type-check and bundle the production game into `dist/`. |
| `pnpm run preview` | Inspect a build on 127.0.0.1:4174 with separate storage. |
| `pnpm run test:smoke` | With `pnpm start` running, verify launch, the old bookmark, the sound bank and rendered frames in an isolated browser. |

The smoke test uses installed Edge on Windows. Elsewhere run `pnpm exec playwright install chromium` first. Override `BROWSER_CHANNEL` with `chromium` or `msedge` if needed. The other scripts in `tests/` include historical migration, performance and visual checks. Some require local evidence or an exported playground. See [AGENTS.md](AGENTS.md) before making changes.

### Source map

- TypeScript and JavaScript in `src/` implement simulation, vehicles, missions, persistence and procedural models. `src/main.ts` starts the game. `index.html` and `src/style.css` define the interface.
- Three.js 0.187.0 provides scene geometry, transforms and fallback renderers. Gelatin 1.9.0 handles the WebGPU frame through `src/gelatin.js` and WGSL shaders. WateryJS 0.8.4 source is pinned in `vendor/wateryjs/`. Terrain, globes and flood simulation use browser workers.
- Web Audio plays 204 cues from 253 edited Ogg clips under `public/audio/phase-7/`. The Vite build copies these and the runtime notices. Keep the [third-party notices](THIRD-PARTY-NOTICES.txt) with releases. The repository [license](LICENSE) is retained. Check rights to generated audio and third-party content before distributing outside the private project.
- `runtime/server.mjs` serves only the built game on loopback and handles local launcher health and shutdown. It does not synchronize players or saves. The dedicated family server and its WebSocket endpoint run separately from this launcher.

### Cloudbreak multiplayer

On the game LAN, open [Home Fleet](https://game.example.invalid/). The dedicated server saves the family world and each pilot's progress. The original rehearsal and solo saves are separate. A parent approves each browser in **Manage pilots & devices**, then creates one pilot per player with a suit, colour and four-digit PIN. Return to pilots, select your own pilot, enter the PIN and choose **Join world**. Use **Save & exit** before changing pilots.

Click once for mouse control. **Esc** releases the cursor. Start on foot facing the Home stairs. Tap **C** to switch views. Hold **C** to [choose a vehicle](#calling-a-vehicle) or press **H** to call the Kestrel. Use **E** to board or exit locally. Other players nearby can pick **Tab → Board** and choose your ship. **K** switches vehicle cameras.

Fly with **WASD**, **Space/Q** for altitude and **Shift** to boost. **F** toggles Kestrel cruise. Steer with the mouse and roll with **Z/C** above 18 m. Left click fires, right click drops a bomb and **B** toggles surface or seabed mode. **H** opens cargo. **X** picks up a highlighted vehicle. At 1,500 m, **M** docks with Meridian. Use **T** to travel.

A free Kestrel jump ends in a hover 18.6 km above the destination. Press **V** to descend, or press it again to cancel and hover. The ship brakes over the last 1,500 m above the landing site. A Kestrel aboard Meridian stays in its berth.

### Visiting an asteroid

- Press **V** within 900 m of a giant asteroid to land. The Kestrel can descend vertically over clear, level rock. Otherwise it looks for a nearby clearing with room for both wings and checks the route around the ridges. Press **V** again to abort. Leave the field before requesting a planetary landing.
- Use **L** in family play or **Shift+L** in solo to illuminate rock ahead of your ship. Solo retains **L** as an alternate landing key.
- **W/S** fly along your view in a jetpack. **A/D** strafe, **Space/Q** control height. Approach any exposed asteroid face to plant your boots. Walk around the surface or press **J** to push off. You can also touch down on Meridian’s exterior roof.
- Hold **C**, choose the Kestrel with the arrow keys and press **E**. It lands beside you on level rock or hovers within boarding distance in open space. Use **E** to board an orbital pickup.
- Use **4** on foot to drill a 4 m cell. Hold to keep boring, then step or fly into the opening. Cavern crystals still use a single extraction lock. The limit is 512 drilled cells per body. The field regenerates after pilots and ships leave the area.
- Keep firing plasma to split an unoccupied giant into five medium rocks. A medium rock splits into four small ones. Each is solid and mineable. Exposed ore and loose pieces can still be collected separately.

### Heavy EVA suits

Atlas has broad shoulder guards and Lyra has a fitted shell. Change your armour colour in the family settings to repaint the shoulders, forearms, shin guards and jetpack housings. Exhaust colour remains independent. **J** switches between walking and flying in the same suit.

In family play, press **L** on foot to light the ground with both helmet lamps. Two nearby pilots can light your path at the same time. The light they cast fades from 24 to 42 metres, leaving their lamps visible. In solo play the lamps switch on automatically in caves and deep water.

To check a build, run `node tests/family-lamps.mjs` in addition to the family suite. The test uses a temporary world, measures three pilots on a moving deck and in an excavated chamber, and checks lamp and exhaust alignment. Set `FAMILY_EVIDENCE` to a fresh directory for screenshots and timings, or set `FAMILY_BASE` to an earlier built checkout for comparison.

### Weapons and excavation in both editions

Aim **4** at a tree, boulder, loose stone or mineral deposit and click once. The beam stays attached through the cut, including a falling slab and reachable sections of the same deposit. Click again to cancel. The highlight shows what the excavator will collect. Plain stones and boulders also yield material.

With mouse control active, scroll through the highlighted equipment bar. **1–3** select the weapons shown for your seat. **4** selects the excavator. Aim the crosshair at nearby rock, including the floor or ceiling of an existing tunnel. Click for one cut or hold and sweep the beam. You can stand still, look straight down to dig a shaft, or aim gently down and walk to carve a ramp. The Kestrel opens a wide tunnel. Step out and use the smaller hand cutter for a walkway. Vehicle speed is regulated near a working face. Release to stop. Choose a weapon again for normal explosive shots. In solo, press **1** again on foot to stow the laser.

Use **Tab** for family actions, including **Navigation → Portal A/B**. Solo retains its own menu. Cutters cannot remove protected ground or bypass travel rules. A submarine still requires water, a boat needs a navigable channel and a train needs rails. Use **L** underwater to inspect the walls. Light fades with depth.

See the [family controls and regression checklist](MULTIPLAYER.md) for the bays, diving, suits, fortress, Meridian, guards and saves.

For a separate local test server, follow [the dedicated server and deployment guide](operations/README.md). The family store is independent of solo browser data. Run `pnpm run test:family` and `node tests/family-browser.mjs` after a clean production build. Add `?renderer=webgl&quality=low` for the low-detail compatibility path.

### Contributing

Start from current `dev` and use a short-lived branch such as `feature/ship-camera` or `fix/shore-foam`. Commit focused changes, push the branch and open a pull request against `dev` with test results, visual evidence when relevant and any save compatibility notes. Keep private planning, personal saves, local tools and built output out of Git. Release with a reviewed pull request from `dev` to protected `main`. A successful main push stages a private release. The game waits until everyone is out before restarting.
