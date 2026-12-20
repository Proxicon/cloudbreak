# Cloudbreak Ford

Cloudbreak is a solo and family multiplayer exploration and engineering game. Drive a mobile fortress, fly between seven worlds, dive, reshape terrain and watch water fill the channels you cut. **Beacon Falls** is the current Gelatin edition. The game lives at the root of this repository. The title still says *Cloudbreak Ford*.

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

### First flight

- Choose **Fly to the falls** or open the [practice flight with saving off](http://127.0.0.1:4173/?falls). Follow the rivers to Beacon Reservoir.
- **Y** boards the ship. Fly with **WASD**, climb with **Space**, descend with **Q**, boost with **Shift**, change cruise mode with **F** and land with **L**.
- Hold the left mouse button to fire. A short right click drops ordnance. **B** selects surface or seabed detonation. Try opening a bank or breaking an ice front on Frostfall.
- At 1,500 m, press **T** for the chart. **1** selects Home and **7** selects Ocean World. See the [fleet and fortress guide](MERIDIAN.md), [water and diving guide](WATERWORLD.md) and [audio guide](AUDIO.md).

Start on **Balanced**. If the default Gelatin renderer fails, try [compatibility mode](http://127.0.0.1:4173/?renderer=compat) or [WebGL 2](http://127.0.0.1:4173/?renderer=webgl). These use simpler water shading. The 40–60 FPS target depends on resolution, hardware and scene.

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

## Development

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
- Three.js 0.187.0 provides scene geometry, transforms and fallback renderers. Gelatin 1.7.3 handles the WebGPU frame through `src/gelatin.js` and WGSL shaders. WateryJS 0.8.4 source is pinned in `vendor/wateryjs/`. Terrain, globes and flood simulation use browser workers.
- Web Audio plays 99 cues from 131 edited Ogg clips under `public/audio/phase-7/`. The Vite build copies these and the runtime notices. Keep the [third-party notices](THIRD-PARTY-NOTICES.txt) with releases. The repository [license](LICENSE) is retained. Check rights to generated audio and third-party content before distributing outside the private project.
- `runtime/server.mjs` serves only the built game on loopback and handles local launcher health and shutdown. It does not synchronize players or saves. The dedicated family server and its WebSocket endpoint run separately from this launcher.

### Cloudbreak multiplayer

On the game LAN, open [Home Fleet](https://game.example.invalid/). The dedicated server saves the family world and each pilot's progress. The original rehearsal and solo saves are separate. A parent approves each browser in **Manage pilots & devices**, then creates one pilot per player with a suit, colour and four-digit PIN. Return to pilots, select your own pilot, enter the PIN and choose **Join world**. Use **Save & exit** before changing pilots.

Click the game once to capture the mouse. Look around without dragging. **Esc** releases the cursor. New pilots start facing the Home fortress stairs. Walk with **WASD** or press **E** to board the craft named on the HUD. At Home you can board your Kestrel directly. To ride with another pilot, have them board first, then use **Tab → Board** and select their name. **E** exits.

In the Kestrel, **F** toggles hover and cruise. Hover with **WASD**. In cruise, steer and climb with the mouse, change speed with **W/S** and turn with **A/D**. **Space/Q** raise and lower the ship, **Shift** boosts, **Z/C** roll above 18 m of clearance and **L** lands. Left click fires plasma (**P** also works). Right click or **R** drops a bomb. **B** switches between surface impact and seabed penetration through ice. **X** deploys selected cargo.

Scroll or press **Tab** for the action wheel. Blue controls the fleet, amber selects weapons, green groups field tools and violet covers exploration. Point or use the arrows, then click or press **Enter** to select. **Esc** cancels. Opening the wheel stabilises your vehicle without pausing other pilots. Click the game if the browser needs permission to recapture the mouse. Climb above 1,500 m and press **T** to travel with your passengers. Each pilot has a Kestrel carrying a Bubble, Sol and ATV. A lost pilot has 15 seconds to reconnect before a passenger can take control.

On foot, press **C** to call your empty Kestrel, **Y** to return to your beacon or Home, **G** to dig and left click to fire. Walk within 5 m of a relic to collect it automatically. Keep your Kestrel on the same planet with a free cargo slot. Land near Home to deliver up to three relics to the gallery.

For a separate local test server, follow [the dedicated server and deployment guide](operations/README.md). The family store is independent of solo browser data. Run `pnpm run test:family` and `node tests/family-browser.mjs` after a clean production build. Add `?renderer=webgl&quality=low` for the low-detail compatibility path.

### Contributing

Start from current `dev` and use a short-lived branch such as `feature/ship-camera` or `fix/shore-foam`. Commit focused changes, push the branch and open a pull request against `dev` with test results, visual evidence when relevant and any save compatibility notes. Keep private planning, personal saves, local tools and built output out of Git. Release with a reviewed pull request from `dev` to protected `main`. A successful main push stages a private release. The game waits until everyone is out before restarting.
