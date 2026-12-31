# Build a Moon outpost

[Feature index](../README.md) · [Moon flight and mining](README.md) · [Workshop and equipment](../../MINING.md)

The Kestrel and mining ship can both start an outpost with empty cargo holds. Each pilot uses the same Field kit and shares the world with the crew.

## Your first workshop

1. [Fly to the Moon](README.md#fly-from-home), land with **V** and step outside. Press **4** and hold the cutter on bare ground for stone. Release and click exposed ore to extract it. Gather **6 stone, 2 iron ore and 1 ilmenite**.
2. Open **I → Build → Stone refinery → Preview on site**. Aim at clear ground. Press **R** to rotate. Hold and drag to adjust the position in 5 cm steps, then release to spend four stone. Press **5** to leave the builder.
3. Walk to the refinery and press **E**. Smelt the iron ore into one iron ingot and the ilmenite into one titanium ingot. Two copper ore or two titanium ore also make one matching ingot each.
4. Build a **Metal crate** with the remaining two stone and the iron ingot. Press **E** at the crate and store the titanium. Reopen it to check for **one titanium ingot**. This workshop works without a beacon.

A depleted seam does not prevent construction. Dig bare ground for stone and use **I → Survey** to look for more ore. Your hand cutter fills your pack. A ship’s beams fill its mining hold.

## Build and expand

| Part or upgrade | Cost | Result |
| --- | --- | --- |
| Stone refinery | 4 stone | Smelt or craft at the bench |
| Metal crate | 2 stone, 1 iron | Local storage |
| Outpost beacon | 2 iron, 2 copper, 1 titanium | Private destination with a 120 m radius |
| First range upgrade | 6 iron, 3 copper, 4 titanium | 240 m radius |
| Second range upgrade | 12 iron, 6 copper, 12 titanium | 500 m radius |
| Landing pad | 16 stone, 4 iron, 6 titanium | 44 × 44 m illuminated deck |
| Industrial upgrade | 4 iron, 2 copper | Automatic processing at one refinery per site |

Metal costs in this table are ingots. Select a part in **I → Build** to check the exact cost and missing supplies. For a shelter, use 12 m foundation bays, walls, ceilings, lamps and a door. Use **R** to rotate, **Page Up / Page Down** for height, **[ / ]** to cycle parts and **5** to finish. Drag a span to extend it. Match an existing part to repair it. Use **X** in the builder to dismantle an eligible piece.

Terrain supporting an intact base or pad is protected. Start a tunnel outside the footprint and dig below the support layer before turning underneath. If the cutter refuses a cut, move the entire cut farther from the supports. A rejected cut yields no minerals.

## Name and connect a site

Place a beacon and press **E** beside it, or open **I → Outpost**. Manage it on foot within **14 m**. Rename it so pilots can distinguish it from other destinations. Use the range upgrade buttons here. The builder shows the target’s distance from the active beacon and its radius.

New construction inside the active site joins it. For an earlier workshop, use **Connected equipment → Join outpost** on each eligible part. A detached crate can serve a workshop anywhere inside the same site. When coverage overlaps, choose the site in **Build at**. Touching structures do not merge outposts.

Empty a crate before dismantling it. Clear pending factory supplies before removing the industrial refinery. Remove member parts before taking down the beacon. A damaged beacon stops being a destination. Repair it to restore its name, connections and permissions.

## Spend cargo without carrying it

On foot, stand within **40 m** of a landed ship. Open **I → Outpost → Supply ship**. Choose a particular hull if more than one is parked nearby. **Nearest** follows the closest eligible ship. The owner can move one item or an entire stack to their pack.

Construction spends the pack first, then the available hold, then eligible connected storage. Manual smelting can draw from the pack and hold. To use a loose crate, transfer its contents to your pack. A ship’s locker is separate from its mining hold. Choosing a crate in Inventory for a manual transfer does not grant permission to spend shared supplies.

To add a 2 km energy dome, see [Aegis construction and clearance](../aegis/README.md).

## Share an outpost

At the beacon, **Private** limits navigation and pad use to the owner. **Invited** uses the individual Visit switches. **Family** opens navigation and landing to every pilot. Other permissions stay separate.

| Pilot permission | What it allows |
| --- | --- |
| Visit | Find the beacon, select it for flight and land on a pad under the Invited policy |
| Operate | Use doors, lifts and refineries |
| Build | Construct and repair parts |
| Spend | With Build, pay for construction from connected output crates |
| Withdraw | Move supplies from the outpost's crates to a personal pack |
| Manage | Configure links and access at the beacon. Only the owner can grant Manage |

For example, give a builder **Build** and **Spend** to let them repair a pad from stored titanium. Leave **Withdraw** off to keep the remaining ingots in the outpost.

Ship owners grant access separately under **Supply ship**. The grant lets a nearby pilot use that landed hold for construction and refining. It does not transfer ownership or control of the ship. Both outpost and ship grants remain active when owners sign out.

## Fly back to your pad

Choose the beacon in **I → Outpost → Moon approach** before departure. Aim at the Moon and use **F**. The crossing takes about a minute beyond the belt. A far-side approach adds a flight around the Moon. At **1.5 km** above the site, press **V** to align with an available deck. Press **V** again to cancel.

- Without a pad, choose clear ground and use normal landing.
- Another ship or an incoming reservation can occupy a pad. If all approaches are blocked, stay in hover, clear the deck and try again.
- If the destination disappears or access changes during the crossing, the ship redirects to normal Moon arrival. Losing the approach near the site returns control in hover.
- Choose **Normal arrival** to clear the destination. For the return trip, aim at Home and engage **F**.

## Set up automatic processing

1. Stand near the beacon. Under **Connected equipment**, choose a stone refinery and **Upgrade**. Keep a metal crate linked as **Output** or **Both** so finished ingots have somewhere to go.
2. Choose **Input** on a crate to feed its ore to the refinery. **Both** accepts ore and receives finished ingots. **Off** stops the link. A pad’s input setting controls automatic cargo delivery independently of landing.
3. At your landed ship, open **Supply ship** and choose the ores to unload at this site. The filter belongs to this hull and one outpost at a time. A confirmed landing on an input pad transfers only selected ore that fits. Other cargo stays aboard.
4. To feed the machine by hand, stand within **14 m** of the industrial refinery and use **Queue** in the Outpost tab. Each button shows the amount of ore it takes. Check **Intake**, **Pending output** and **Processed**. Pause or resume at the beacon.

A working refinery completes one recipe every half second of simulation time. Intake and pending output each hold up to **2,048 units**. When output backs up, empty a connected crate or link another. Accepted ore stays in the machine after takeoff. The server keeps the refinery running while you explore other worlds or the crew is offline.

**Check a delivery.** Select only ilmenite, land with 12 ilmenite and 8 iron ore, and allow the processor to finish. An empty output crate should now contain 12 titanium. The 8 iron ore should still be aboard.
