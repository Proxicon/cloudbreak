# Cloudbreak Ford · Immersive Audio

[Start Cloudbreak Ford](README.md#start-on-this-pc) or join your LAN host. A click unlocks browser sound. Use **Options** to set overall volume and individual channels.

## Moon flight and excavation

The Moon shares the existing orbital score. There is no local weather bed. New local Stable Audio 3 Small effects are in the phase 7 bank. The vehicle cues represent machinery heard in the cockpit or through a suit. Target markers and passing dust are silent.

| Event | Local cues | Mix |
| --- | --- | --- |
| Assisted course and remote recall | `lunarLock`, `lunarRecall` | Interface confirmation for the pilot |
| Engine spool, sustained burn, braking and arrival | `lunarIgnite`, `lunarBurn`, `lunarBrake`, `lunarArrive` | Vehicles, one loop per ship, pitch and gain follow thrust |
| Exposed ore lock, contact and release | `lunarBeamStart`, `lunarBeamLoop`, `lunarBeamHit`, `lunarBeamStop` | Combat, one working sound per tool even with four beams |

An assisted crossing keeps the engine loop and score through the change of terrain. The warp sequence and normal orbital afterburner attack are suppressed during guidance. Pausing the crossing stops the loop. A ship losing its last mining target releases its working sound. Remote tools use their hull position.

To check the mix, use isolated Edge profiles and disposable family worlds. Set `GAME` and `WWQA` as in the flight guide. Run the full solo trip with `FULL=1` and `node tests/lunar-render.mjs return`. Use `LUNAR_AUDIO=1` with `node tests/family-lunar-browser.mjs`. Run `node tests/moon-mining-browser.mjs` for the miner, then repeat with `kestrel`, `family`, `family kestrel` and `family remote`. Inspect the master captures for clipping, repeated ignition, abrupt cutoff, masked impacts and any loop remaining after landing or dismount.

## Cavern and flight sounds

Seven locally generated Stable Audio 3 Small SFX recordings use the same master and channel controls in solo and family play.

| Channel | Action | Cue |
|---|---|---|
| Interface | Enter or change a fortress excavation station | `podlock` |
| Combat | Start, sustain and release a fortress cutter | `borespin`, `borecut`, `borestop` |
| Environment | Mount or recover a Helios floodlight | `helioson`, `heliosoff` |
| Vehicles | Touch rock with a Kestrel in a tunnel | `wingbump` |

Only `borecut` loops. The beam grows louder under load and keeps the existing rock impact and fracture layers. Bystanders hear the operator's work in world space. The selector stays private. The forge retains its standard crafting sound. Mounted lights run silently. Wing sparks share the contact thud, and sustained contact stays quiet until the pilot pulls clear. Jetpack posture, deck attachment, strata and daylight add no extra voices.
## Asteroid flight, extraction and shipbuilding

The orbital bank uses local Stable Audio 3 Small SFX renders. The edited Ogg files and playback settings live in `public/audio/phase-7`. The orbital cue names are unique and independent of the original engine recordings.

| Mixer | Event | Cues |
| --- | --- | --- |
| Vehicles | Afterburner crosses ignition, thrust rises, then approach braking | `starignite`, `starburn` (loop), `starbrake` |
| Vehicles | Powered mining hull, scaled with thrust | `starengine` (loop) |
| Combat | Miner volley and physical asteroid contact | `starcannon`, `starcrack` |
| Combat | Giant or medium rock splits, pitched by parent size | `starsplit` |
| Vehicles | Suit boots seat on an asteroid face | `starboots` |
| Interface | Previous or next vehicle on the wrist display | `wristselect` |
| Interface | Glove communicator button press | `wristcall` |
| Combat | Beam attaches, pulls and ends on arrival or cancellation | `starlock`, `startractor` (loop per emitter), `starrelease` |
| Interface | Pilot scans, delivers material or finishes a hull | `starsonar`, `stardock`, `starforge` |

The local one-shots use Stable Audio 3 Small SFX. A split adds a rolling rock tail to the existing plasma contact. The boot cue plays once per attachment, including nearby pilots. The wrist response is local to the caller. Browsing plays one short radio switch sound per selection. Holding or dismissing the screen is silent. The existing confirmation sounds at finger contact. The rebuilt miner retains its thrust, landing, ramp and four-beam sounds. The lighting changes and camera moves are silent. The new vehicle-channel bay latch plays once when the Kestrel begins lowering a personal ground vehicle. The flight and tractor loops fade independently. Hand drilling uses the extraction beam and stops on release. Landing and searchlights use the same ship and switch sounds as their existing controls. Camera movement, field markers, distant regrowth and unpowered berths are silent. Slots use the ship ID or the active extraction number. Closing the session retires transient pulls. Use `tests/orbital-mining-browser.mjs` and `tests/shipyard-browser.mjs` to record the game after the compressor. Check the approaches with the view inside and outside the ship. Listen through the change to hover and confirm there is no continuing thrust or tractor loop.

## Ground fires and driving lights

Five new mono clips come from local Stable Audio 3 Small SFX recordings. Listen in solo and family play.

| Channel | Event | Cue |
|---|---|---|
| Environment | A dry patch catches | `firecatch` once, with nearby simultaneous hits grouped |
| Environment | Sustained fire | `firebrush` from the closest patch, fading with distance and at burnout |
| Environment | Natural end | `fireout` as the last flame subsides |
| Environment | Water quenches a patch or a hot shot hits ice | `firequench` with the steam |
| Interface | The driver cycles low beams, roof flood and off with **L** | `roadlight` once per press |

Scorch recovery, drifting embers, automatic headlights, brake and reversing lights and the glow around existing engines are silent. Engine and weapon sounds keep their own channels. Joining an existing fire starts its nearby crackle without replaying the original hit.

After building, set `GAME` to the staged index and `WWQA` to an empty capture directory. Run `node tests/drive-audio.mjs --fires` for the hand weapon, Arc, mute and resume, steam, range and reload. Run the standard driving capture for the Kudu switch. Use `FAMILY_EVIDENCE` with `node tests/family-fire-view.mjs` to record the family mix during a volley and reconnect.

Run `node tests/drive-audio.mjs family --fires` to hear a passenger ride in a remote Kudu, then switch the lights in their own ATV and listen to nearby fire from the cab with music enabled.

## Atlas and Lyra

The heavy suits add nine mono Ogg clips from three local Stable Audio 3 Small SFX recordings. In solo and family play, the same boot contact drives the leg pose and the Environment channel. The wearer hears each contact in the centre. Other pilots hear it at the moving pilot's position, fading with distance. First person keeps the same timing.

| Action | What to listen for |
| --- | --- |
| Walk or run | Five `evaboot` variations combine a heel strike and a short piston return. Listen for grass, rock, steel, powder or shallow water underneath. A planted boot on a moving deck stays quiet. |
| Jump | One of two `evajoint` sounds marks the push off. Steps stop until a boot touches down. |
| Land | Two `evaland` variations add weight to one contact with the surface. A faster descent gives a stronger impact. |
| Swim | Deep water gets one `packwater` splash. Movement through the water uses `paddle`. |

All three new cues end on their own. Weight shifts at rest, glowing lenses and automatic solo lighting stay silent. The family torch switch uses Interface, and the jetpack motor stays on Vehicles.

For a listening check, compare a walk, a run and a jump in both cameras. Ride a moving fortress without walking, then cross its deck. In a cave, listen to another pilot passing close by and again beyond 36 metres. Turn the lamps on and off, lift with the jetpack and descend onto rock, then repeat over water. Check for a single impact and a clean motor cutoff. Repeat with music, mute and resume. Listen after changing seats, rejoining and travelling to another planet.

## Mining and building

The field kit adds 15 mono Ogg clips across 12 cues. They were made locally with Stable Audio 3 Small SFX in LiteRT on the Windows CPU. The private workstation keeps the masters. Solo and family use the same clips and mixer.

| Channel | Action | What to listen for |
| --- | --- | --- |
| Interface | Open or close **I**, then choose Survey and scan | `kitclick` marks the latch. `oreping` sweeps up and fades. |
| Interface | Receive materials or move them between stores | `oregrab` rattles at a lower pitch during a transfer. Only the operator hears it. |
| Combat | Hold the cutter against an ore face | Three `orestrike` variants alternate over short bursts of `oreload`. A section gives way with `orecrack`. |
| Combat and Environment | Cut a tree | Two `woodstrike` variants mark impacts. `woodfall` follows with a low thud and branches settling. |
| Environment | Smelt or craft at a bench or aboard ship | `oreforge` hisses as the ingot cools. Tools use a quick `panelmend` ratchet. |
| Environment | Place, repair or dismantle a span | `panelset` locks the span in place and plays lower during removal. Repair uses the slower `panelmend` ratchet. |
| Combat | Damage or breach a panel | Timber takes a woody hit. Harder surfaces ring. Listen for `panelbreak` as the wall fails. |

The cutter motor follows the trigger on bare ground. Harvesting follows confirmed contact. Repeated strokes limit the impact load sound to one burst per 380 ms. The operator hears the cutter and forge at the centre of the mix even with a distant chase camera. Bystanders hear the work site with distance, direction and underwater filtering. The scanner and inventory are private.

### Field interactions

Twelve additional local Stable Audio 3 Small effects cover sustained extraction, access controls and the flight pack. The four sustained sounds use crossfaded loops. The rest play once per event.

| Mixer | Event | Cue |
| --- | --- | --- |
| Combat | Acquire a resource | `linkpulse` engages once at the first confirmed contact. |
| Combat | Hold on ore or wood | `fluxfield` carries the low electrical sound. `veindraw` adds a granular stream for minerals. `woodflux` crackles as the tree cut closes. Pitch rises with progress. |
| Combat | Release or finish | `linkoff` tails off an interrupted pull. `veinfinish` or `cauterise` marks completion. |
| Environment | Open and close a door or ride a lift | `irisopen`, `irisclose` and `hoistride` play at the mechanism. |
| Interface | Attempt to use a locked object | `denied` plays for the operator. |
| Vehicles | Engage the jetpack | `jetsurge` follows thrust and stops when flight ends. |

Hover labels, gauges, light, stationary furniture, placement previews and gradual regrowth are silent. Surfacing, water movement and Kestrel retrieval retain their existing vehicle and water sounds.

With `WWQA` and `GAME` set as below, run `node tests/harvest-listening.mjs` and `node tests/building-listening.mjs` in solo and repeat with the argument `family`. Run `node tests/family-flight-deck.mjs` for takeoff, hover, landing and Bubble’s instruments. Listen to the captured output and check that releasing the cutter or turning off the pack retires both sustained layers.

### Listening rehearsal

Use a fresh build and set `WWQA` to an empty evidence folder outside the release. Point `GAME` at the staged solo index on loopback. Run `node tests/industry-listening.mjs` and then `node tests/industry-listening.mjs family`. Repeat with `MUSIC=1`.

Solo starts with an empty pack. It gathers timber, stone and iron, builds a workshop, repairs a wall and smelts iron on a moving fortress. The pilot flies to Ember and surveys again after reloading the save. The family pass starts a disposable world on `FAMILY_PORT` (default 4896). It supplies timber, stone and two copper ore. The pilot earns iron at the seam, crafts a scanner aboard Alpha, saves and rejoins.

Listen to the stereo WAV captures beside each JSON report. The recording comes from the game’s limiter. Confirm the ore strike is audible through the motor, each award sounds once and a remote miner fades out at distance. Check the bench latch and quench against the sound of the base. Look for stray tool sounds after travel, pause, mute and reload. Keep recordings and the production catalogue out of the game.

## Ground fleet

The solo and family clients share the same local Stable Audio 3 Small SFX cues. The Vehicles channel follows the simulated pose. Each moving source has its own loop slots. A passenger hears the same motor as the driver. Distant sounds fade with distance, and an unoccupied vehicle has no engine loop.

| Action | Cues and listening check |
| --- | --- |
| Call or recall | Listen for the Kestrel approach, `roadgate` during remote pickup, then `baylink` as the bay engages and `liftbeam` during unloading. A rejected reservation has no delivery sound. |
| Start and stop | `wheelstart` and `wheelstop` serve the ATV, Kudu and Springbok. The Pangolin uses `pwrstart` and `pwrstop`. |
| Driving | Compare `quadload`, `kududrive`, `bokdrive` and `pangodrive` at idle, full throttle and on an incline. The ATV retains its original idle. |
| Road contact | `tyregrit`, `snowroll` and `roadwet` follow the contact surface. `tyreskid` follows measured slip. `climbgrip` follows suspension articulation and grade. |
| Loose rocks | `tyrerock` alternates two short tyre thumps with a gravel crunch. Speed changes their level and pitch. Listen for separate axle contacts, then stop on a rock. Holding the suspension compressed should stay quiet. |
| Large rocks | Two `boulder` takes alternate as the tyres mount a ledge or a rock stops the vehicle. Listen for the deep tyre thump and loose stone over the suspension and motor. |
| Mature trees | `trunkhit` marks a stop with a heavy wooden crack and a brief metal rattle. Hold the throttle against the trunk and check that the bang plays only once. |
| Small trees | `sapling` snaps and rustles as the vehicle flattens the tree. The fallen tree stays quiet. |
| Jumps and bumps | `drivelift` replaces rolling in the air, `axlehit` marks a hard landing and `brushhit` marks a collision. A pair should produce one impact. |
| Fortress | `trackload` follows ground movement and `trackbrake` marks a stop. Check that lift and sailing drop the land loops. |

Use the two listening passes in [DRIVING.md](DRIVING.md). Inspect the captured master output as well as event names. Check camera changes, mute, pause and resume, the same driver near and far, a crew transfer and an empty vehicle. Keep recordings outside the release.

For a repeatable rock crossing on Ember, set `GAME` and `WWQA` as above and run `node tests/drive-audio.mjs --rocks` and `node tests/drive-audio.mjs family --rocks` in separate capture folders. The solo cabin pass turns the music back on. Compare the gravel over the engine with the remote pass and listen through the following stop.

For the Pangolin on Home, repeat both commands with `--obstacles` in place of `--rocks`. Listen for the oak impact at the roadside and again inside with music on. Check that the distant pass stays quiet, the birch gives way with a snap and the large rock sounds distinct from loose gravel. All three cues end on their own. Approach speed affects their volume even when a collision immediately stops the wheels.

## Family flight and weather

The flight set contains 20 edited Ogg cues generated locally with Stable Audio 3 Small SFX. The bank maps each key to its `fv-` file. The crew client compares consecutive snapshots for one-shots and updates loops with each rendered pose.

| Action | Cues and listening check |
| --- | --- |
| Jetpack | Vehicles plays `packfire` on ignition and varies `packburn` with load. Listen for `packbrake` at cutoff or during a fall, then Environment’s `evaland` on land or `packwater` in water. |
| Kestrel | Call an empty ship. Follow `fanstart`, `fanhover`, `flyby` and low-altitude `vectorwash` through approach. Check `fanstop` and `rampdrive` as the ship settles. Board and hold Space. The fans should start while still parked. Pitch up in cruise to hear `cruiserush`. Check inside and outside in Vehicles. |
| Shield | With the ship parked use Y twice, allowing a second between presses. Check `fieldrise`, steady `fieldhold` and `fielddrop` in Vehicles. Repeat with takeoff to cut power. |
| Weather and terrain | Compare `rainfall` in Environment with a clear interval and submerged listening. Compare a Frostfall wing impact (`iceburst`) with a dry rock strike (`rockburst`). |
| Controls | Listen for `lampswitch` on both light changes and `runshift` when changing Always run in Options. Both use Interface. |

Use isolated test pilots and record the Web Audio output at the compressor. Repeat with music, after muting and resuming, and after leaving the planet. Listen for residual loops after a stop, exit or reconnect. Never capture microphone or pilot data.

## A listening trip

1. At Home, walk away from the plant and turn around. Listen for the motor behind you. Try the valley again at dusk.
2. On the fortress, listen as the engine strains, the tracks roll and the ramp settles. The terrain pulse has a separate launch and landing. A new channel makes more noise while the basin fills.
3. From exploration, press **Tab** then **2** to board Bubble on Home. Use **Q** to dive, **Space** to rise and **R** to scan a fish in the window. **N** opens the journal. Listen as the surface fades behind the cabin.
4. In the ship, **K** switches between the cabin and chase camera. Climb to 1,500 m for the orbit music. Press **T** and then **7** for Ocean World. Let a theme finish. The next passage follows a quiet stretch of 15 to 40 seconds.
5. Try the boat lock, the train and both Titans. Each travels with its own engine or foot rhythm.

## Regional storms

Walk from the Riverlands into shelter during a shower, then fly up through the cloud base. The rain loop follows local intensity in the environment mix, softens under cover and fades out above the deck. It retires when the shower ends. Each nearby lightning event can trigger one positional thunderclap after the sound travel time. Reduce flashes controls the light independently. Pausing, muting and travel use the existing mixer.

The faint leader, forks, repeat flashes and cloud afterglow are intentionally silent parts of that one event. The original thunder and distant tail share the contact point and delay. A new visible strike can begin while the first sound is still travelling.

The regional weather and diving update adds six locally generated and edited Stable Audio 3 Small SFX takes. The phase 7 bank now has 127 cues and 159 clips.

| Cue | Bus | Listening check |
| --- | --- | --- |
| `finedrops` | Environment | Fine droplets crossfade into the heavier rain loop between the fringe and core of a shower. |
| `farpeal` | Environment | Beyond 1.2 km the thunderclap has a longer, rolling tail. Both parts use the same strike and acoustic delay. |
| `snowdrift` | Environment | Frostfall snow has a light whistle that rises with gusts. |
| `gritwind` | Environment | Listen for grains sweeping past in a dust or ash cell on Ember or Inferno. Ember’s gusts and compact dust devils show that same wind. Individual grain flights are silent and add no separate loop. |
| `cavewash` | Vehicles | The propeller gains a hollow underwater echo beneath a submerged roof. Surface, exit or leave range to retire the loop. |
| `skyselect` | Interface | Each change of the local weather quality selector produces one short click. |

Wind, grass, canopy, footsteps and jet exhaust keep their movement sounds. Clouds, shadows, distant rain curtains outside the shower and colour changes at sunset are silent. Wind and precipitation follow local conditions. Switching the weather detail keeps the audio mix intact.

Set `GAME` to the staged index and `WWQA` to a disposable evidence directory. Run `node tests/field-mixer.cjs` with `WEATHER_AUDIO=1` to capture the storm mix, check the rain voice and count thunder events.

## Meridian

The version 7 bank now contains 101 cues and 133 Ogg files. Production recipes, mastering scripts and the combined catalogue are kept locally under planning/phase-8/audio/. Preserve the earlier bank and catalogue when remastering.

| Action | Listen for |
| --- | --- |
| Approach and walk aboard | `cathedral` rises with proximity and softens upstairs. Door drives use `aperture`, landings use `skylock` and the lift uses `skyrail`. The deck reuses steel footsteps. |
| Launch and sail | `ignite` gives way to the looping `fusion` exhaust. `skywash` marks water contact and `floatdrive` changes with speed. Anchor reuses the beam and splash. |
| Travel | `rift` charges the remote portal. `arrive` accompanies the fortress or the following mothership. The bridge uses the existing warp cue and orbital score. |
| Plasma drop | `orbcast` and `orbfall` lead into the existing terrain or water response. A camera drag is silent. |

## The 7.4 fleet

The bank now contains 87 cues and 119 clips. The five launch cues are `wingorb`, `railorb`, `fortorb`, `titanorb` and `anchororb`. A pair of wing shots sounds once. Both Titans use the same voice, with a faster burst for Flame arc. Hold a heavy fortress charge for the rising whine and one ready click, then release to launch.

The closest ball carries one moving `orbrush` sound on Combat effects. Listen for `earthhit` on dry terrain or `vaporhit` where the shot meets water. Each contact has two takes. A miss fades away. Burning plants stay on Environment. Listen on Vehicles for the incoming ship, surfacing, tractor beam and latch. Try **K** in Anchor or either Titan to hear the cabin change.

For future edits, consult the local takes, staging scripts and production catalogue under planning/phase-7/. Keep the original and 7.4 entries together when rebuilding the bank.

## Listening controls

Open **Settings** and expand **Audio mixer**. Use Tab to focus a level, arrow keys for fine changes and Home or End for the full range.

| Control | Starting level | What it changes |
| --- | ---: | --- |
| Master | 40% for new players | Everything, including menus |
| Music | 65% | Planet and orbit themes, musical flourishes |
| Vehicles | 78% | Propulsion, tracks, cabins, robotics and transfer |
| Environment | 83% | Water, weather, wildlife, footfalls and local machinery |
| Combat effects | 74% | Game actions, impacts and contact effects |
| Interface sounds | 86% | Controls, sonar, prompts, warnings and discoveries |

**M** toggles the master during play. The train route selector and open maps retain their own M shortcut. In orbital flight M docks the small ship. Use Settings for volume there. **Reset cinematic mix** restores only the five groups. Master volume and mute stay where you left them. Settings belong to the browser profile and are separate from the playground save.

Phase 7 adds 16 music passages across seven worlds and orbit. The original 109 edited clips and the ten additions for 7.4 were produced locally using Stable Audio 3 Small via LiteRT. This is the private family build. The optional local 5.2 archive keeps its original audio.

## Beacon Falls

The soundscape uses the existing edited Phase 7 bank. Each active mountain spill competes with nearby spills for a single positional pair, refreshed about ten times per second. Rapids follow the lip, spill follows the impact zone and paddle adds intermittent splashes at the base. As the cut drains, the sound follows the active drop and fades when the drop dries. The side pool uses the river bed. Surf follows distance to the coast and the underwater filter follows camera depth at the moving surface.

These are environment voices. Ship hover, weapons and vehicle operation retain their individual cues. Pausing suspends the scene. Travel clears the previous spill selection. Practice, the upgraded copy and the original keep their save data separate. Gelatin mixer changes use gelatin-mix-v1. No new masters or generated sounds ship in this release.

Validation is in planning/gelatin/evidence. The flight log records active loops and decode errors after shooting. The voyage log and liftoff.wav and recovery.wav cover departure and return. The recorded WAVs are test evidence only.

## Headwaters to sea

The updated canopy, rock surfaces and shore foam are visual details. The waterfall sheets and impact mist follow the same flowing edges already used by the positional water sounds. The shore wash shares the existing surf bed. Starting, draining, submerging, pausing and travelling still use the Beacon Falls cues and mixer. Individual particles, leaf motion and glints stay silent to avoid adding a voice per instance. See planning/gelatin/landscape/evidence/flight-gelatin.log for the browser check.

## Globe preview

The preview uses the existing Phase 7 bank. Switching to cruise and back triggers the servo cue. Lift, hover, landing, boost, paddle, rail and carrier flight retain their movement and contact sounds. Water spray and new dust grains remain silent individually. Dropping a charge uses orbfall and orbcast. Water contact uses vaporhit. Terrain contact uses earthhit and blast. A remote event changes the distant terrain silently. Excavation plays earthhit with a lower pitch for the Titan. Module placement and repair use servo. Crew transfer uses steel. No new sound files were shipped.

The release samples the diver and listener inside the actual cave and storey. A sealed room suppresses the underwater filter and dive loop as its pump drains it. The suit lamp is silent. Water levels use the existing dive, surf and footstep cues. tests/globe-mixer.cjs captures only the test game's compressor in a disposable browser. The five-scene listening sample and logs are in planning/gelatin/globes/release-checks. The clip concatenates short excerpts. The edge and tour checks cover cancellation, mute controls, pause, resume, travel and decoding. The Frontier run repeated these checks. tests/field-mixer.cjs adds two drops, a parked deck and three different emitter distances. The two browser output captures in planning/gelatin/frontier/features/mixer.wav and planning/gelatin/frontier/stress/field.wav were auditioned. The latter has a silent interval around the deck transition. These excerpts verify cue changes and relative levels, without measuring physical speaker output or providing a continuous spatial recording. No new bank entries or runtime masters were added.

## Water and ice, phases 18–30

The existing environment mixer follows the lip and pool on active flow edges. Rapids and spill rise with flow, paddle accents mark the pool and the beds fall away as the edge dries. Damp sand, reflections, individual foam bubbles and the static ice lid are silent. Offshore swell uses the surf bed and boat motion keeps the hull and wake cues.

Breaking a shelf triggers a positional debris impact. Large breaks play lower. Small pieces make short paddle sounds on re-entry and settle without a persistent voice. Seabed bombs use orbcast and orbfall, a fracture at the ice, vaporhit at the water, then earthhit and blast at the bed. Returning pressure can trigger a second fracture. Surface shots stop at the first exposed surface. Plasma steam size and lifetime track shot energy and wet contacts use the existing rate-limited vaporhit. Distant simulation and checkpoint restoration do not replay old impacts.

The water release uses the shipped bank. No masters or generators ship with it. In a disposable Edge session, tests/audio-tour.cjs decoded 131 files and checked theme changes, stale loops and missing-menu fallback. tests/field-mixer.cjs with ICE_AUDIO=1 also records a Frostfall strike from the game compressor. The six-second mono excerpt in planning/gelatin/watery/final/ice.wav was auditioned. The shot and splash stand out over a lower wash. The event log records the debris, impact and secondary break separately. This checks the game mix, with no claim about speaker output or every distance under the ice.

## Dedicated family game

The family client uses the same bank and mixer as solo. Open **Options** with **Comma**. The browser remembers the master and music, vehicles, environment, combat and interface levels. Entering a new world retires old loops. Unoccupied, parked vehicles are silent. Test in the foreground because background tabs suspend sound.

- In `crew-sound.js`, pilots use the displayed boot contacts and mechs use distance between server poses. Check both suits for footfalls, hydraulics, thrusters and touchdown. Check the fortress tracks and brakes, ramp motor and lift, ATV, approaching train, horn, switch and brake, ship hover and cruise, Anchor wake, Bubble ballast, pod departure and arrival.
- In `crew-view.js`, `plasma.ts` and `audio.ts`, match charge, muzzle report, nearest passing shot, smoke, water vapor, rock blast, guard and shield feedback to the replicated actions. Nearby simultaneous shots share the short sound cooldown. Separate projectile paths and impacts remain visible.
- Check wind and wildlife, canopy, river, falls, surf, machinery, dam and lock, diving, cabin and orbit beds. Visit each world, check score rotation and mute each bus separately. Verify levels after rejoining. `tests/audio-tour.cjs` checks all bank files. A loopback family session with `?qa` exposes `crewReport()` for audio events and plasma contacts.
- In a family cavern, check the jet bed during hover and boost, with no walking sounds until touchdown. A detached rock plays debris at ground impact or a splash in water. On Frostfall a plasma hit hisses with vaporhit. The first ice crack uses debris, followed by water impacts from the falling slabs. Snapshot corrections keep the same animation and must not repeat the crack.

## Family sky and descent

Planet wind scales the existing environment wind loop. Free fall adds a speed-driven rush and pitch rise on that same voice, even in calm weather. The jet, a seat, splashdown or touchdown ends the rush. Air steering has no footfalls. Water entry uses paddle, landing uses the ground or deck contact cue. The Sky panel uses the interface click. Solar motion and steady light strips are silent. Vertical Kestrel travel retains its hover and engine beds.

Cross-planet Kestrel recall uses a positional **rift** on the departure world and **arrive** on the destination. One event per end plays in the vehicles group. Hover follows the descent, landing marks contact and the owner's scan confirms boarding range or the remaining walk.

Family weapon feedback starts the existing combat voice at the local muzzle or bomb rack when input is sent. The server echoes the shooter and input sequence. A matching echo takes over the preview without a second launch sound. Nearby listeners hear the confirmed event. Falling ordnance, impacts, steam and explosions remain tied to server events. Repeat the two-pilot check in MULTIPLAYER.md with sound enabled and with combat muted.

## Planet effects

The suit pilot light and colour selector have no sustained sound. Jet ignition, flight load, lift, descent and cutoff follow the existing positional jet, hover and fortress loops. Contact and landing retain their movement cues. Inferno uses the existing fire bed for pools, spill and ash. Its local visual simulation adds no independent voices. The planet wind, grass and bird poses retain the existing environment and wildlife mix. No second upstream sound engine runs.

## Excavation and diving

This bank uses original non-musical effects produced with OpenAI Sound, edited locally and shipped as Ogg files in the phase 7 bank. The masters and audition reports stay outside the build. The existing aircraft lift was retained after comparison.

| Mixer | Trigger | Cues |
| --- | --- | --- |
| Combat | Engage the cutter, sustain the beam, encounter rock, release | cuton, cutbeam, cutstone, cutload, cutfall, cutoff |
| Vehicles | Begin changing depth, hold thrust, settle | trimvalve, trimpump, trimwash, trimstop |
| Vehicles | Sustained jet thrust under the ignition transient | jet |

The coil stays on across sections. A fresh fracture adds a sharp crack and starts the crossfaded piston and pulverised stone loop. The last contact trails off into a short shale fall, including when the operator releases mid-cut. The two new Sound recordings supply these three edits. Air alone gets no stone effects. Bubble uses two separate sustained beds so holding Q does not restart the valve. A parked or unoccupied submarine should have no trim drive. Distance attenuates other operators. Check the final mix in both clients by holding a cut through several sections, releasing, descending continuously and reversing. Repeat with a second listener. Verify that menus, loss of control and travel leave no stuck loop.

## Frostfall, swash and Inferno

Both solo and crew mixers use the Environment channel and the listener's current planet. The five new clips were generated on the local Stable Audio workstation, auditioned and staged separately. The runtime contains the edited Ogg takes and bank entries. Prompts, durations and seeds stay in the local alternate catalogue.

| Key | Trigger | End |
| --- | --- | --- |
| `powder` | A boot touches fresh snow | One shot |
| `runnel` | Nearby shallow meltwater is moving | Stops on stagnation, departure or drying |
| `washback` | Breaking foam or the exposed shallow shore | Falls away offshore or underwater |
| `magmaflow` | Nearby molten channel with pitch following heat | Stops when the flow cools or leaves range |
| `basaltset` | The tracked molten surface hardens at the listener | One shot |

Deposition, gradual grip changes, subsurface bookkeeping and motionless basalt are silent. Existing ice fracture, digging, engines and sea beds continue separately. Solo and family playback captured both flow and solidification with music muted. Also check near and distant mixes, moving and parked vehicles, pause, mute, travel and reload with normal settings. Use disposable accounts and listen to actual game output before release.

## Erosion, rockfalls and mining

The geology update adds 17 mono Ogg edits under 11 keys. The source was generated locally with Stable Audio 3 Small SFX on the Windows LiteRT workstation. The alternate catalogue, seeds, prompts, WAV masters, gain and trim decisions stay outside the game.

| Mixer | Keys | Timing and position |
| --- | --- | --- |
| Environment | `bankrun`, `bankmud`, `bankdrift` | Rain loosens soil at the eroding bank and rolls gravel to the downhill deposit. Transfer volume drives gain and pitch. |
| Environment | `slabcrack`, `slabslide` | The split starts at the failed support. One crossfaded loop follows the descending mass and ends on contact. |
| Environment | `oreland` | An exposed mineral strikes the next floor. Height controls impact gain and pitch. Free fall is silent. Simultaneous contacts share one attack within 140 ms. |
| Environment | `slabland`, `slabice`, `slabwater` | The landing point selects a ground thud, Frostfall crack or splash. Submerged roof fragments also use the splash. |
| Environment | `slabsettle` | Loose stone rattles briefly after dry or frozen contact. |
| Combat | `rockchip`, `rockbreak` | The cutter strikes a formation or slab. The final mining stroke breaks the slab. The operator hears the tool centrally and other pilots hear it at the strike. Only the collector hears the Interface pickup. |

Weathering without displaced material, protected sites, settled blocks and background erosion on empty planets are silent. Loading a saved slab does not repeat its fall. The existing cutter ignition, load, beam and release remain on the Combat channel.

Run `node --test tests/geology-audio.mjs` for timing, positions, clearance and cleanup. For listening, build both clients, set `WWQA` to a fresh evidence folder and `GAME` to the local preview index. Run `node tests/geology-listening.mjs` and `node tests/geology-listening.mjs family`, then repeat with `MUSIC=1`. Family uses a disposable server on loopback port 4935 by default. Listen to the captured stereo WAVs alongside the mixer reports. The Home gate falls through normal cutter input. The cabin and Frostfall checks stage impact events on the test server because natural slides seek safe dry footing.

## Orbital approach

The Kestrel braking thrusters use the new single take `skyflare` on Vehicles. The downward crossing of 1,500 m above the chosen landing site triggers it once. Solo uses the piloted ship, and family uses the server landing task and the ship's position for remote listeners. A transfer still uses `warp` and a completed landing retains its contact cue.
## Moon outposts

The phase 7 bank includes eleven locally generated Stable Audio 3 Small effects. `postBuild` and `postUpgrade` mark successful construction and refits. `postBeacon` confirms the local pilot’s navigation choice. `postAlert` warns of a lost approach. `padAim`, `padTouch` and `padCargo` follow alignment, contact and accepted transfers. The refinery uses `kilnStart`, the positional `kilnRun` loop, `kilnLoad` for completed work, and `kilnStop` when work ceases. The antenna and idle deck lights are silent.

Use the [outpost route](docs/moon/outposts.md) on the Moon. Listen on foot near the processor, fly out of range and return. Stop the machine with ore remaining, resume, empty it and change worlds. Repeat with another pilot operating the machine and with an unoccupied ship on the pad. Check the environment bus for machinery and the interface bus for navigation feedback. A stopped or distant machine should leave no audible loop.

## First Oasis

Ten new local Stable Audio 3 Small effects live in the phase 7 bank. The private production catalogue records the original takes. Ship only the edited Ogg clips and their bank entries. The mixer follows confirmed server actions and visible movement. A parked tanker is quiet with its valve shut. Natural irrigation, soil drying and time passing are silent. The first visible growth and full crown each have a foliage cue.

| Event | Cue | Mixer |
| --- | --- | --- |
| Fabrication, hitch and landing feet | oasislink | Vehicles |
| Pipe, pump and outlet switching | oasisvalve | Vehicles |
| Moving pipe and pump load | oasisdrive, oasispump | Vehicles |
| Discharge and unattended outlet | oasisflow | Environment |
| Filling a pack and spraying | oasisdraw, oasishose | Vehicles |
| Reverse beam in contact | oasisearth | Vehicles |
| Uprooting and planting | oasisplant | Environment |
| New leaves | oasisgreen | Environment |

Use a fresh `WWQA` folder, the built client and server, and a free `FAMILY_PORT`. Run these in sequence.

```sh
node tests/family-tanker.mjs listen
node tests/family-oasis-grove-browser.mjs listen
node tests/oasis-listening.mjs
```

The first two capture the piloting and gardening actions with the normal mix. The third records a second pilot and a parked outlet with the score muted. Review the three stereo captures and event reports for masking, repeated starts and an audible stop when a control is released. The tap reads only the game output after its limiter.

## Aegis

The atmospheric pump, incoming water and plasma reactor use positional environment loops (`aegispump`, `aegisleak`, `aegiscore`). The airlock cycle, mounted equipment, ignition, deployment, shutdown and final sector use `aegislock`, `aegisfit`, `aegisstart`, `aegisrise`, `aegisoff` and `aegisgrid` on physical construction events. `aegispass` and `aegisblock` accompany actual flight contacts on the vehicles channel. The distant orbital field and the survey map are intentionally silent. To check the mix, cycle a submerged lock in both directions and cross a dome with and without Visit clearance.
