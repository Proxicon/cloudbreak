# Cloudbreak family flight guide

[Play on the LAN](https://game.example.invalid/). Each pilot has a personal fleet. Everyone on a planet shares terrain, enemies, relics and other crews. The minimap points north. Look for gold relics, blue fleet contacts, red hostiles and your own Kestrel marked K.

## Fly together

1. Hold **C** on foot or press **H**. Wait for touchdown. If both deck pads are busy, call from clear ground. Press **E** when the right craft is named. Nearby passengers can use **Tab → Board** and select the pilot.
2. Press **K** for the cabin and **F** for Kestrel cruise. Climb with **Space + Shift**. Above 1,500 m, press **M** to dock. If Meridian is elsewhere, summon the free carrier with **M** and press it again to dock.
3. **T** while docked takes the carrier, other berthed craft, people in the hangar and nested cargo together. An active Meridian pilot has priority. Press **M** to launch. **E** steps into the hangar. **G** at the lift cycles through observation, command and hangar levels.
4. Use **Save & exit** when finished. The HUD shows the age of the last server checkpoint. An update waits until everyone has left for a full minute. A passenger may take the helm after a disconnected pilot's 15-second reservation expires.

## Regression checklist

| Solo reference and issue | Multiplayer check |
| --- | --- |
| Local boarding and exits #8 | **E** exits a high seat into the pack and a submerged Bubble into the water. Reconnect on that planet. Only **Y** or Return requests rescue. |
| Movement and portals | Tap **C** for first or third person. **J** or double jump enables the pack. **Space/Q** climb or descend, including underwater. Place **1** and **2** on safe ground. Stand beside a linked ring and press **V** to cross. **X** removes that end. |
| Flight and visibility #9 | Check the approach and slowdown, cabin, exhaust, wing lift jets, grass, dust and spray. **L** on water extends floats. Descend below sea level in a wide dry excavation. Water, decks and ice still provide support. |
| Bays and tractor #10 | Look for the ATV behind the ramp. **H** in the Kestrel opens Bays. Choose Deploy or Deploy & enter. Hover below 145 m over open water for Bubble or Anchor. For Sol and ATV use level ground or ice below 180 m. Break the ice first if needed. Hover within 25 m horizontally of an empty vehicle. **X** starts pickup or cancels an active beam. Driving alone, **C** calls your free Kestrel to retrieve you with the vehicle. |
| Battle suit | **WASD** walks, **Space** lifts, **Q** descends and **L** lands. **1/2/3** select pulse, terrain cannon or short flame shot. Hold left to fire. |
| Fortress and carrier #11 | Board on deck. **W/S** drive, **A/D** turn, **Space/Q** fly and **L** lands. Aim independently with the mouse. **M** docks a flying fortress. Check crew and cargo after a group jump. |
| Guards and shield #12 | Ember through Verdara have three guards per remaining relic. Check shared health bars, stun, landed Kestrel protection and two plasma hits per enemy. Clear the patrol. Walk within 5 m to collect, with the ship on the same planet and a free cargo slot. Land near Home to deliver. Home and Ocean World stay peaceful. |
| Persistence #13 | Compare saved ticks, restore a separate copy and verify world identity. Combat snapshots use the background writer. Pilot, seat and inventory changes force a durable save. |

## Save compatibility and scope

An existing Kestrel with room and no boat aboard receives one personal Anchor. The shared boat stays in place. No reset is needed. See [operations](operations/README.md) for recovery. Run scripted tests on disposable worlds only.

This checklist covers reported paths against [Meridian](MERIDIAN.md) and [Waterworld](WATERWORLD.md). The dedicated server has separate controls and rules. The solo challenge, detailed construction editor, full rail routes, dam controls and solo save imports are outside these checks.
