# Cloudbreak Ford contributor guide

## Repository and scope

This is the playable Gelatin edition of Cloudbreak, a browser sandbox with a destructible landscape, rivers, ocean travel, ice, a mobile fortress and a fleet spanning seven planets. Work from this root. Ford is part of the game title. There is one maintained source tree. Read [README.md](README.md) for the supported commands and launch URLs.

- Start with `git status -sb`. Keep unrelated work intact. Branch from current `dev` using `feature/...`, `fix/...` or `chore/...` and make focused commits. Send feature pull requests to `dev` and release pull requests from `dev` to `main`. Include scope, validation, graphics evidence for visual changes, save impact and a rollback plan. Keep main protected. Its push pipeline can release to the game guest.
- Use Node.js 24, pnpm 11.25.0 and `pnpm install --frozen-lockfile`. Commit package and lockfile updates together. Never hand-edit `node_modules`, compiled bundles or test-generated module copies. Keep `planning/`, evidence, exports, credentials, caches, runtime state and local archives out of commits. Check `git diff --cached --stat` before pushing.
- Keep durable task notes, local test reports and explicit next steps under `planning/<topic>/`. Paths under planning and the audio workstation below refer to optional local material. A fresh clone must build and play without any of it. Link shared decisions and reproducible steps in tracked documentation or the PR.
- The local Node server is a loopback static host. Keep gameplay and persistence out of that launcher. Use a fresh workspace for future CI builds since Vite preserves older bundles locally. The dedicated server has a separate entry point. Read [operations](operations/README.md) before changes to server, CI or deployment.

## Feature documentation

- Keep [the feature index](docs/README.md) current in the same change as every new or modified game feature. Read the relevant reference first. If a feature has no page, create one under `docs/<topic>/` and link it from the index. Use subpages for individual mechanics and cross-link related topics. For example use `docs/moon/` for lunar mining and outposts, `docs/mining/` for shared mining rules, or `docs/vehicles/`, `docs/home/` and `docs/weather/` for those systems.
- Describe the behaviour a player can use in this version. Include how to start, controls, costs or limits, outcomes, solo and family differences, persistence, recovery and a short way to check the behaviour where relevant. Keep a brief change history in the index. Update affected guides when controls or rules change and remove stale advice. Keep plans, tentative values, test captures and private data out of the feature reference.
- Before delivery, run `node --test tests/feature-reference.test.mjs` to check index coverage and relative links. Compare instructions with the current code and gameplay checks. Identify any behaviour still awaiting a live check in the handoff.

## Family server

- Keep authoritative state in `server/game.mjs`, `server/land.mjs` and `server/storage.mjs`. Movement uses 20 fixed steps per second. The world advances even with nobody connected. Validate input, seat epoch, planet, range, permissions and cooldowns on the server. Never trust a client position or an uploaded solo save.
- `server/index.mjs` serves the family web app and WebSocket endpoint. `crew.html`, `src/crew.js`, `src/crew-view.js` and `src/explorer.ts` own the interface, rendering and local effects. Reuse the solo terrain, water, audio and vehicle code. Keep authoritative time independent of frame rate. Avoid changes that silently drop active passengers or duplicate cargo.
- Run `pnpm run build`, `pnpm run test:family` and `node tests/family-browser.mjs` on disposable data. Include failed-login, reconnect, three-pilot transfer, recovery and empty-server tests when relevant. Never record real pilot details, PINs or session cookies. Rehearsal data must never become family data.
- The deployment controller lives outside the downloadable release. Install changes to host-side code separately after review. Never give job containers an SSH key, the Docker socket or game storage. Preserve the idle grace, latest-main verification, save isolation and rollback check.

## Engine and simulation

- `src/main.ts` wires the UI, input, fixed game logic, renderer and checkpoints. `src/expedition.ts` handles travel. `src/saves.ts` validates imports and reads IndexedDB. Keep old saves readable. Test migration, save, reload, recovery and duplicate tabs before changing storage. Keep the origin `http://127.0.0.1:4173`, redirect for old Gelatin bookmarks and existing storage keys stable.
- Three.js owns procedural geometry, transforms and fallback rendering. `src/gelatin.js` bridges the scene to Gelatin WebGPU and incorporates `src/meridian.wgsl`. Inspect both WebGPU and the Three.js paths before assuming a material or shader change reaches all players. Use `src/relief.js` for procedural texture detail. Keep mesh generation deterministic where a seed controls gameplay.
- `src/terrain-data.ts` and the terrain and globe workers supply geometry. `src/flow.ts` and `src/flow-worker.ts` advance floodwater. Keep worker transfers and synchronous fallback consistent. Use `src/swell.ts` for ocean motion and vessel sampling, `src/whitewater.ts` for spill effects and `src/pack.ts` for ice fracture, pressure and floating pieces. Check a wide crater breach against the 20–30 second goal for 90% fill. Preserve playable currents, destructible ice, underwater seabed impacts through ice and power-scaled steam.
- Gelatin uses the WateryJS Open Sea spectrum, transform and surface shader. Check the shoreline, breaking crests, deck and flight views and Frostfall calving in motion. Avoid repeated stripes, disconnected foam or floating ice meshes. Keep the vendored source pinned under `vendor/wateryjs/`. Record upstream revisions and any changes in `THIRD-PARTY-NOTICES.txt`, preserve licenses under `public/` and keep the lockfile in sync with the engine.
- Aim for 40–60 FPS. Profile in real scenes. Lower distant rendering costs first and check for worker stalls and GPU allocations. Preserve player graphics choices, gameplay timing and sound.

## Planet effects and upstream sources

Cloudbreak uses small, pinned MIT source subsets. Consult the upstream README and source at the revision in THIRD-PARTY-NOTICES.txt. Refresh the imported files and their relative imports together, retain each LICENSE under vendor and public, and keep game adapters separate. No demo pages, extra renderer, runtime downloads or asset packs are needed.

- [FireyJS](https://github.com/maxliebscher/FireyJS) supplies the palettes, propulsion presets, balloon valve and basalt thermal response. See vendor/fireyjs, src/ignition.js, src/burner.ts and src/magma.ts. Keep exhaust in local nozzle coordinates. Validate colour changes per pilot on the server. Match the active driver first and use the owner when unoccupied. Inferno uses persistent thermal layers in src/basalt.js. Keep natural vents, flowing lava, mineable basalt and the cave journal separate from swimming, damage and floodwater. Preserve occupied spaces when cooling. Check the same passage before and after a restart.
- [GeoloJS](https://github.com/maxliebscher/GeoloJS) provides cave strata in `src/caverns.ts` and formations for `src/field.ts`, `src/landmarks.ts` and `src/frontier.ts`. Keep world coordinates continuous across sections, preserve ridge footprints and check new supports after digging. Run `node tests/field.mjs` for hit and lip alignment.
- [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS) supplies the weather model, storm fronts and precipitation. `src/fronts.js` samples the seed and simulation clock for both flight paths. Keep the family clock authoritative. Check `src/climate.ts`, `src/squall.ts`, `src/weather.ts`, `src/gelatin.js` and `src/meridian.wgsl` together. Test a stopped sun, late join and interrupted ascent.
- [WeedsJS](https://github.com/maxliebscher/WeedsJS) supplies the grass profiles, swept contacts, plant and moss geometry and reef recipes. `src/terrain-data.ts` and `src/field.ts` share the habitat sampler. Preserve cleared cells, openings and shore lanes. Test contact, flight, recovery and regrowth with `node tests/living-landscapes.mjs`. To regenerate `src/specimens.js`, run `node tools/bake-landscapes.mjs <WeedsJS-root> <GeoloJS-root>` with the pinned source checkouts and the game's Three.js version. Normal builds use the checked-in data.
- [animaJS](https://github.com/maxliebscher/animaJS) provides sampled swallow flight tracks for the existing birds. Bake shared wing poses in src/growth.ts and keep the flock and sound positions together.

Run node --test tests/planet-effects.test.mjs tests/wave-field.test.mjs and node tests/planet-checkpoints.mjs alongside the family suite. Check idle and active flames, pilot colour replication, planetary transitions, open and sealed lava passages and both rendering paths.

## Private installs

These rules apply to every new feature. Preserve the private family playground, its browser origin and preferences, and the original 5.2 option where installed. Use disposable browser profiles and read-only inputs for replays. The optional `public/classic/` archive and its WAVs stay local. A clean build hides the old player button.

## Models and light

- Design original Cloudbreak assets. The 7.3 ship and fortress set the close-up standard. Review the ramp, wing and deck captures in planning/phase-7/7.3/evidence. Match the reference finish with wide brushed titanium surfaces, inset graphite, restrained champagne gold trim, shaped seals and readable glazing. Let wildlife, vegetation and planet palettes retain their own identities.
- Build a high-poly near model with a considered silhouette, smooth curved sections, bevels that catch light, a finished underside, believable thickness, working joints and real scale. Model features that change the outline or cast recognisable shadows. Use surface maps for grain and fine seams. A pile of unmodified primitives or a higher segment count alone fails this standard.
- Keep contact points, paths, seats, controls and clearance dimensions in simulation coordinates. Drive the visual model, attachments, lighting and sound from the same pose. Check boarding, turns, reversals, slopes, moving decks, camera modes, saves and recovery wherever applicable. Give viewers a steady horizon and respect Reduce camera shake independently of Reduce flashes.
- Reuse the materials and helpers in src/forge.ts. Combine fixed pieces, instance repeats, keep moving pivots independent and simplify distant silhouettes in stages with hysteresis. Budget by projected size and distance. Release or reuse resources on scene changes. Keep nearby detail legible while reducing distant foliage, reflections and spray under pressure. Never change the saved preset, simulation or audio to recover frame time.
- Review near, play and distant views in sun, shade and motion. Include contact shadows with the sky clock running and stopped. Moving subjects must refresh their shadows in the current frame. Keep Low shadow-free. Check all presets with WebGPU, ?renderer=compat and ?renderer=webgl. Record actual backend, timings and screenshots. Check for flicker, clipping, popping and accumulating resources.

## Sound is a release requirement

- Every new audible action, vehicle, tool, effect or weather state must ship with newly generated local audio. Include start, sustained motion, load, contact and stop where applicable. Document intentional silence. Existing cues may supplement the new recordings.
- Map each cue to the actual gameplay event and mixer channel. Verify the dedicated family client with a disposable pilot, including remote and unoccupied vehicles, and check solo where supported. A bank entry, file download or trigger log alone is insufficient. Listen to captured game output, check for masking and missing or stuck loops, and record the test in the PR. Hold the release until these checks pass.
- In Windows PowerShell, run Stable Audio 3 Small SFX or Music through the local LiteRT CPU environment. Choose an unused take name, description, duration and seed. This is an example only.

```powershell
Set-Location -LiteralPath 'C:\ai\CloudbreakAudio'
.\.venv\Scripts\python.exe generate.py sfx anchor-bow-01 "Heavy cutter bow parting a gentle swell, two soft water impacts, open sea, no music or voices" --seconds 8 --seed 7312
```

- Audition the WAV. Record key, name, kind, seconds, seed and prompt in phase7.json or alternates7.json. Check grouping after prepare7.py strips trailing 1s and 2s. Review variants, seams, peaks, tails and loop settings. The original script writes to the live game and production catalogue. Redirect both destinations in a staging copy and compare the result with the bank and planning/phase-7/Production.json before promotion.
- Connect events and positional loops in src/scene-audio.ts or src/audio.ts with the right mixer group, distance, speed and depth. Verify near and far playback, inside and outside, music on and off, repeated actions, pause, mute, resume, reload and travel. Check for duplicate voices and stale loops. Listen to the result in motion. Update AUDIO.md. Ship edited Ogg clips and the bank only. Keep generators, weights and WAV masters outside the runtime.

## Before delivery

In a separate checkout, run `pnpm run build` and `pnpm test`. Use `pnpm start` then `pnpm run test:smoke` in another terminal. Run affected logic and browser checks from tests against the staged build. Set GAME to its index URL and WWQA to an isolated evidence folder where supported. Edit source files and assertions, never the qa-*.mjs copies generated by tests/fixture.mjs or tests/replay.mjs.

Compare three matched Edge runs of tests/valley-perf.cjs using DEFAULT_EDGE, STRESS_VALLEY and SOAK_VALLEY on the 2,351-edit valley export. Check steady, breach and ten overlapping edits, water progression and reload. Investigate median throughput below 90% of the previous build or p95 frame time above 120%. Check the water fallback with BLOCK enabled. Report any missing evidence.

Retain the known-good entry page and its referenced assets. Install hashed assets and workers before switching dist/index.html. Verify the local server and continue a test save in a fresh profile. Never reset or replace the family save to test a change.
