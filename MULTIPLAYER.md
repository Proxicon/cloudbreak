# Cloudbreak Ford multiplayer flight guide

Use the address supplied by your LAN host or [start the local game on Windows](README.md#start-on-this-pc). Both use the same multiplayer client. The local launcher binds to this PC on port 4173. It has its own world, pilots and progress. For a shared expedition, join the same LAN world. See [first-time setup and joining](README.md#cloudbreak-multiplayer).

Each pilot has a personal fleet. Everyone on a planet shares terrain, enemies, relics and other crews. The minimap points north. Look for gold relics, blue fleet contacts, red hostiles and your own Kestrel marked K.

## Fly together

1. On foot, hold **C** until the wrist display opens. Release **C**, choose your Kestrel, a miner or a ground vehicle with **←** or **→**, then press **E** to call it. **Esc** cancels. **H** calls the Kestrel directly. The ship must have no occupants, including seats held for reconnecting passengers. For a ground vehicle, wait on level ground while the Kestrel fetches it, then watch it come down in the tractor beam. **X** cancels the delivery. See [ground fleet](DRIVING.md) for bay and recovery rules. A distant ship folds into a blue ring, reappears about 1 km above a nearby landing spot and descends with its cargo. The approach is shorter under a roof. Wait for touchdown. If both deck pads are busy, call from clear ground. Press **E** when the right craft is named. Nearby passengers can use **Tab → Board** and select the pilot.
2. Press **K** for the cabin and **F** for Kestrel cruise. Point the nose up in cruise to climb. Above 1,500 m, use **Tab → Dock** to enter Meridian. If the carrier is elsewhere, use **Tab → Summon** first.
3. **T** while docked takes the carrier, other berthed craft, people in the hangar and nested cargo together. An active Meridian pilot has priority. Use **Tab → Launch** to leave in the Kestrel. **E** steps into the hangar. **G** at the lift cycles through observation, command and hangar levels.
4. Use **Save & exit** when finished. The HUD shows the age of the last server checkpoint. A LAN release waits until everyone has left for a full minute. A passenger may take the helm after a disconnected pilot's 15-second reservation expires.

## Sky and flight

- Press **~** or the backtick key, or click **Sky** with the cursor released. Anyone can pick Dawn, Day, Dusk or Night, pause or restart the clock, choose a one, two or four hour cycle, and change wind. Everyone on that planet sees the change. **Resume** closes the panel. It leaves a paused sun in place.
- The Sky panel reports local conditions, cloud cover and the estimated base above sea level. The same storm can be overhead for one pilot and on the horizon for another. **Options → Weather quality** switches between Low, Medium and High immediately. Each browser remembers its own choice. Medium is the default.
- The default two-hour cycle has about 90 minutes of daylight. Wind changes foliage and ambience. It adds gentle drift in flight. Footing stays steady. Hangar lighting has independent power.
- **Bubble** can dive through flooded openings and travel under overhangs. **Q** dives, **Space** rises and **L** toggles the lamps. Leave room for the pods when turning. Dry rock, a narrow entrance or an incompletely flooded passage can stop the hull. Back up or adjust your depth. **E** lets you swim out at depth.
- **K** switches between chase view and the Kestrel cockpit. The left gauge reads speed in metres per second and the right shows signed altitude in metres. Both stay at screen resolution even when the world renderer reduces detail.
- Hold **Space** through one second of fan spin-up to lift off. **Space/Q** give fine vertical control even in cruise. **F** toggles mouse-steered cruise. Release both lift keys and point up above 1,000 m to accelerate towards Meridian. The ship eases back near the deck. Brief control gaps level the craft. Longer stalls pause travel until fresh input. Menus and disconnects switch to hover.
- **E** from an airborne Kestrel or walking off the Meridian starts a skydive. **WASD** steers, **C** changes views and **J** can engage the jetpack. During fast falls the pack brakes, swivels you upright and hovers briefly before touchdown or splashdown. Hold **Space** to cancel the flare. Reduce flashes hides wind trails.

- **Always run & boost** starts on. Hold **Shift** to walk or slow the jetpack or Kestrel. Switch it off in **Options** to use **Shift** for running and boost.
- Toggle the torch with **L**, the HUD or **Tab → Utilities → Torch** on foot, in water, in the Kestrel or in a battle suit. The light stays under manual control. **V** lands the Kestrel or suit.
- A parked Kestrel starts unshielded. The pilot can toggle the field with **Y**, its HUD button or **Utilities → Shield**. Powering up for flight drops the shield. On foot **Y** still requests rescue.

- Scroll to change tools. Press **1–3** for the displayed weapons and **4** for excavation. Only the driver can operate vehicle tools. Click to cut the first nearby surface under the crosshair. Hold left and aim freely to keep cutting, even while stationary. Cut into an existing floor with the hand tool to make a narrow walkway. Use **Tab** to open Actions.

- With the cutter (**4**) selected, click a highlighted deposit once to mine exposed faces. Click again to cancel. Aim at bare ground and hold to dig behind the deposit.
- Cutting through a spring bed above Beacon Reservoir diverts water into the opening. The lower reach can dry out until the pool fills. A lower outlet can keep the flow diverted. On Inferno, dig below the lava level and connect the cut to an open vent or lake. An intact roof or a cooled plug can block that route.

## Regression checklist

| Feature and issue | Multiplayer check |
| --- | --- |
| Local boarding and exits #8 | **E** exits an airborne Kestrel into free fall and a submerged Bubble into the water. Reconnect on that planet. Only **Y** or Return requests rescue. |
| Movement and portals | Tap **C** for first or third person. **J** or double jump enables the pack. **Space/Q** climb or descend, including underwater. Place both endpoints from **Tab → Navigation** on safe ground. Stand beside a linked ring and press **V** to cross. **X** removes that end. |
| Flight and visibility #9 | Check the approach and slowdown, cabin, exhaust, wing lift jets, grass, dust and spray. Land on open water with **V** and check the floats. Descend below sea level in a wide dry excavation. Water, decks and ice still provide support. |
| Bays and tractor #10 | **H** opens the Kestrel bays. Four heavy slots fit Bubble, Anchor, Sol and the shared Nova. The ATV, Kudu, Springbok and Pangolin each have their own slot. Choose Deploy or Deploy & enter. Hover below 145 m over open water for Bubble or Anchor. For the others use level ground or ice below 180 m. Break the ice first if needed. Hover within 25 m horizontally of an empty vehicle. **X** starts pickup or cancels an active beam. Driving alone, **C** calls your free Kestrel to retrieve you with the vehicle. |
| Battle suit | **WASD** walks, **Space** lifts, **Q** descends and **V** lands. **1/2/3** select pulse, terrain cannon or short flame shot. Hold left to fire. |
| Fortress and carrier #11 | Board on deck. **W/S** drive, **A/D** turn, **Space/Q** fly and **L** lands. Aim independently with the mouse. **M** docks a flying fortress. Check crew and cargo after a group jump. |
| Guards and shield #12 | Ember through Verdara have three guards per remaining relic. Check shared health bars, stun, landed Kestrel protection and two plasma hits per enemy. Clear the patrol. Walk within 5 m to collect, with the ship on the same planet and a free cargo slot. Land near Home to deliver. Home and Ocean World stay peaceful. |
| Persistence #13 | Compare saved ticks, restore a separate copy and verify world identity. Combat snapshots use the background writer. Pilot, seat and inventory changes force a durable save. |

## Save compatibility and scope

Each server keeps its own SQLite checkpoints. The HUD reports the age of the last one. Use **Save & exit**, restart a disposable server, rejoin and check your location, seats, inventory, excavations and water levels. An existing Kestrel with room and no boat aboard receives one personal Anchor. The shared boat stays in place. See [operations](operations/README.md) for recovery. Run scripted tests on disposable worlds only.

## Field checks for issue 16

Use two pilots on a disposable world. Let one fly and the other watch or ride. Disconnect, reconnect and restart the test server before checking the result again.

- Fire Kestrel over open water and a dry wall. Expect two wing projectiles, separate trails, sprays on the water and plumes on rock. Overlapping surface shots share a crater. Drill sideways in a deep shaft and fly through the mouth. The roof must remain solid. Check that the HUD still shows save age if drilling pauses for memory.
- On Nova and Sol use **1** for twin pulse, **2** for terrain cannon or **3** for flame arc. The wheel lists all three. Anchor fires from the bow. Fixed and mobile artillery have three settings. Hold left for up to two seconds to charge, then release. **K** switches between gun sight and chase. Check aim, smoke, impact, engine, footfalls and landing.
- Use **E** beside the rear ramp, clear of its sweep, or **G** from the fortress helm. Follow the lit path to the flight console. Use **E** there for the flight view and on the gun deck for the sight. Land Nova on the aft markings. Drive, turn, fly and exit. Verify both riders, the rotating tracks and the six lift jets. A legacy fortress named Rail remains in place as Delta. The train has its own seat.
- Approach Meridian in the Kestrel and press **V** over a clear bay or choose **Tab → Dock** for assistance. On foot in the hangar press **P**, choose one of six stops and press **Enter** to ride. Walk up your parked Kestrel's rear ramp. **E** at the ATV takes its seat, **W** drives out and **G** loads it again at the ramp. From the Meridian helm **R** recalls a clear fortress. **T** opens the chart and **1–7** chooses a planet. A free Kestrel can travel independently above 1,500 m.
- In Bubble use **L** for headlights. Check the moving underside of the sea, horizontal fog, deep shade and seabed at depth. **R** scans a fish in view, **N** shows the journal and **E** salvages at a wreck with hold space. At Beacon Dam try **U** for gates, **Backslash** for a breach, **O** for the pump and **G** to use the lock in a boat. Leave the area and verify dam controls disappear.
- **T** on foot at Home calls the train. Board locally with **E**. Use **T** to choose a station, **A/D** at switches, **Space** to brake and **H** for the horn. In the ATV, drive east through the eight Ford Run gates in order and compare the recorded best after reload.
- On foot press **5** for the habitat editor. Brackets select a piece, **R** rotates, **Page Up/Down** changes height and left click places or repairs. **X** removes, **Z** undoes and **B** operates nearby hardware. Check that another pilot can open a door and cannot remove your work.
- **Comma** opens **Options** for audio channels, sensitivity, drag to look, weather, graphics, reduced flashes and camera shake. **Balanced** and **Low** apply after reload. Browser preferences remain local. The server owns all positions, seats, discoveries and construction. Previous browser playgrounds remain separate.

### Response under load

The reticle pulses when you fire or release a bomb. The local pilot sees the start of a shot immediately. The server confirms both wing bolts and controls cooldowns, impacts, excavation and cargo. Other players see the confirmed shot. Movement keys send the new direction when pressed and released. The camera, pilot and vehicles move along a shared timeline between server positions. A train can coast visually for two missing steps. Straight Kestrel cruise can bridge a longer gap, up to 380 ms or 80 metres. The server still owns every position.

To reproduce the stress check, use a verified, isolated copy of Home with two test pilots. Park two Kestrels side by side under a solid ceiling. Alternate simultaneous left clicks and simultaneous bomb releases every 1.25 seconds for four rounds each. Compare both cell counts against the server, then walk and ride one train together at full speed. Measure click to first local frame separately from WebSocket acknowledgement, frame intervals and message sizes. Measure boarding and the initial world download separately from travel. Loopback builds with `?qa` expose the last local release through `crewReport().feedback`.

To check for stop-start movement, fly a level Kestrel in cruise above open terrain with the camera aimed straight ahead. With Always run off, allow four seconds to reach 185 m/s. Sample the camera and pilot on each new frame for at least ten seconds, including a checkpoint. The local QA report gives the frame timestamp in milliseconds, server tick, camera eye and pilot position. Compare distance divided by elapsed time and count stationary frames. Repeat with a passenger or a second pilot, on an untouched planet and with an excavated Home save active. A stable average frame rate alone can hide repeated stops.

## River and cavern visual check

On an isolated Home copy, open a bank beside the railway and let water enter a tunnel. View the entrance from above, from inside and at water level. Check that waves and reflections continue across the opening and that lowering the water reveals the rock without a second sheet or a row of white steps. Compare a steep drop with shallow rapids in sunlight and shade. Repeat after rejoining and with `?renderer=compat` and `?renderer=webgl`. Both use Three.js WebGL 2. The four-metre simulation still owns depth, collision and flow. Clients share corners on connected surfaces and curve the visible plunge between samples. Run `node tests/field.mjs` for the inlet, stacked passages, drain and drop checks.

For a repeatable two-pilot check, build the game and run `node tests/family-flood-perf.mjs twin` in a disposable checkout with Edge and WebGPU. Both pilots excavate during flooding, with one rendering at 1920 × 1080. Repeat with `twin-dual` to render both on the same GPU. See [frame and water measurements](GELATIN.md#reproduce-locally) for comparison rules.

## Aegis access and saves

See [Aegis and underwater bases](docs/aegis/README.md) for construction, pressure control, flight clearance and recovery.
