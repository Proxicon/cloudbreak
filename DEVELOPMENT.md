# Development controls

For a local test build, set both switches before building the game. These switches are off by default.

```powershell
$env:VITE_CLOUDBREAK_DEBUG = '1'
$env:CLOUDBREAK_DEBUG = '1'
pnpm run build
```

Use the [solo or family startup instructions](README.md). Point the family server at a disposable world. Every signed-in pilot can use the console in a development session. Commands write to the current save, including newly berthed miners and partial harvests. Solo free flight still has saving turned off.

## Command entry

Press **/** or select **Console** near the clock or Sky controls. Search by item name, object type or variant. Select with **↑** and **↓**, complete with **→**, then press **Enter** to run. Selecting a row also fills the entry. **Esc** returns to play. The game keeps the existing Sky shortcut **`** in family mode. The console releases flight and weapon controls while typing. The family world continues to advance.

| Example | Result |
| --- | --- |
| `give ironOre 50` | Adds 50 units to your pack. Each item can hold up to 999,999 units. Enter a positive whole number. |
| `spawn tree oak` | Plants a cuttable oak on clear ground ahead. |
| `spawn rock ironOre` | Places an exposed mineral deposit. |
| `spawn formation gate` | Places a rock formation with a supported base and a clear landing for its slab. |
| `spawn asteroid giant iridium` | Places a mineable asteroid ahead above 22 km. Sizes are small, medium and giant. |
| `spawn miner` | Adds a new mining ship at Meridian without consuming materials or changing a workshop order. |
| `spawn kestrel` | Recalls your existing Kestrel to an open landing area. |
| `spawn Kudu` | Calls your own ground vehicle. Springbok and Pangolin are also available. |

Move beyond the starting base and face open, dry ground for surface commands. Protected routes, occupied ground and existing sites remain clear of new specimens. If space is tight, move farther out and retry. The reply includes the actual distance and coordinates. Each planet can store 128 placed surface specimens, and the shared asteroid record holds 150 test asteroids.

Choose **4** and click a highlighted specimen once. With family drag-look enabled, use a right click. A tree should fall and pay once. A formation should keep its beam while the slab drops, then pay once after the slab breaks. Click again during a cut to cancel.

## Live performance

In solo **Settings** or family **Options**, choose the readings under **Live performance**. Each switch stays set after closing the menu and reloading. FPS and frame time sample real display intervals. Renderer shows the active graphics path and drawing resolution. Solo counts local simulation steps. Family reports the observed server tick rate against its 20 Hz target and the latest authoritative tick.

## Verification and return to an ordinary build

Use fresh profiles and an isolated evidence directory for these checks. Run the browser tests against the staged build with the local server running.

```powershell
$env:GAME = 'http://127.0.0.1:4173/'
$env:WWQA = 'planning/asteroid-mining/console-evidence'
node --test tests/family-development.test.mjs tests/family-rockfall.test.mjs tests/prospect.mjs
node tests/development-browser.mjs
node tests/development-browser.mjs family
```

Remove both switches and rebuild before sharing a release. Replace the web entry pages and restart the family server with the matching bundle. An open solo console checks the current entry page before granting anything. The family server checks each command itself. Existing progress remains readable. A development server also accepts `CLOUDBREAK_DEBUG=0` at startup to disable commands.

```powershell
Remove-Item Env:VITE_CLOUDBREAK_DEBUG, Env:CLOUDBREAK_DEBUG -ErrorAction SilentlyContinue
pnpm run build
node tests/development-browser.mjs release
node tests/development-browser.mjs family release
```
