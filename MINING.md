# The first workshop

Open **I** or choose **Inventory**. The pack travels with your pilot. Survey, smelting and building each have a tab in the same kit. **Backslash** now breaches Beacon Dam. **R** aboard Bubble still scans wildlife.

## Start on Home

1. Choose **Survey → Scan terrain**. Select a reading and follow its compass bearing, distance and vertical offset. The starter tips point to timber beyond the bare valley, stone and a shallow iron outcrop when available. Ordinary signals give approximate depth. Look for coloured faces in a cutting or cavern, too.
2. Choose **4**. Aim the excavator at the trunk or the exposed face and hold fire. In the family drag-look mode use the right mouse button to cut. Each face takes repeated strokes. Exposed iron gives ore. Digging ordinary ground yields stone more slowly.
3. Leave the stump for a new tree. It sprouts after 90 seconds and matures after ten minutes of simulation if it still has room. Cutting the stump clears that spot. Different species produce timber, hardwood or exotic wood.
4. With **2 timber and 2 stone**, select **Build → Workbench → Preview on site**. Choose clear, level ground outside landing areas. Release the left button to place the table. Walk up to it and select **I → Smelt & craft**. A fortress or Meridian also has a forge.
5. Smelt two iron ore per ingot. Keep an ingot for a blast door and one for a lamp. Give each bay a foundation, four sides and a ceiling. Put a crate in a second bay. Use **E** in solo or **B** in family play to operate the door.

## Build and reinforce

Select a material and a part. Drag across a wall or drag a rectangle for a foundation or ceiling. Each bay spans 12 m. A single placement can cover five bays or a 5 × 5 area. Turn with **R**, change storey with **Page Up / Down**, and cycle parts with **[ / ]**. Red means something blocks the site or supplies are missing. Cancel a drag with **Escape**. Use **5** to leave or reopen construction.

The first bay snaps to the terrain in whole metres. Nearby bays align to the same level. Excavate enough height for a six-metre storey. Clear the whole area of vehicles, trees, rock faces and passengers. The server checks every piece again on release. A rejected span costs nothing.

Choose the same piece and material over a damaged section to repair it. Choose another grade to replace the surface. **X** dismantles a targeted part. Empty a crate before removing it. A breached crate keeps its contents until repaired. Removing a part gives no free stock. The smaller quick-build pieces also cost stone.

## Find the strongest materials

| Planet | Look for | Use |
| --- | --- | --- |
| Home | Iron inland, copper by rivers and coast, stone and woodland | First forge, lighting, doors and vehicle scanner |
| Ember | Titanium in high ground or deep rock | Strong panels and orbital scanner |
| Frostfall | Nickel below the ice in submerged rock | Steel and deep scanner |
| Lumina | Crystal in low or moist ground | Deep scanner and star alloy |
| Inferno | Tungsten beneath basalt | Star alloy |
| Verdara | Manganese in wet terrain, exotic trees | Steel and strong timber structures |
| Ocean World | Cobalt on the deep seabed | Star alloy |

Keep a scanner in the personal pack to use it. The handheld reaches 240 m. Craft the vehicle scanner with iron and copper to search 820 m while aboard. Upgrade with titanium and two copper ingots for a 5.2 km regional survey from Meridian. Crystal, nickel and copper unlock mineral and size identification.

Mine giant deposits in sections. A dry pocket can open around the core. After the last section is gone, a replacement site becomes eligible elsewhere on that planet after 20 minutes. Occupied or disturbed sites are skipped. Existing holes remain open.

Two iron ingots, one nickel and one manganese produce three hardened steel. Titanium, tungsten, cobalt and luminous crystal produce two star alloy. A star alloy wall has 900 strength and requires weapon power 12 or higher. Select a grade in Build to see its strength and resistance.

## Family bases

Supplies start private. Choose a nearby crate or locker under **Spend from**, then store or take one item or the whole stack. Selecting a store uses your pack first and the selected container for the balance. An owner can share vehicle storage, base storage and building rights separately. Move close to a base to see its controls under Inventory.

The first builder owns a new connected base. When the primary owner is offline, the building and 12 m of surrounding terrain are protected, even if another builder is playing. The server checks again at impact. A seat reservation cannot keep a raid active. Existing unassigned bases remain protected until a parent uses **Family settings → Review pilots and devices → Assign unowned fortress** to choose the location and pilot.

## Saves and verification

Solo mining progress uses playground version 10. The existing browser origin, previous checkpoint, old import formats and garage data remain supported. Empty any affected crates before regenerating a planet. Family schema 5 stores stock, permissions, durable command receipts and resource changes with the world. The server keeps a pre-upgrade copy before starting a writable session.

Run `pnpm run build`, then `node --test tests/industry.mjs tests/prospect.mjs`, `node tests/home-shelter.mjs --solo`, `node tests/home-shelter.mjs --family` and `pnpm run test:family`. The Home scenarios start empty, position test pilots at checkpoints along the route and report travel separately. They measure reproducible costs and game actions. A first-time player's learn-and-build time needs a separate playtest.

For releases, follow [operations](operations/README.md). Keep the matching app and world pair for rollback before reopening. Preserve newer progress and repair forward after play resumes. Never point an older binary at a schema 5 world.
