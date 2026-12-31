# Driving in Cloudbreak Ford

## Pick a line

The existing ATV is short enough for tight turns and fits the Kestrel ramp. Keep it for Ford Run. Approach a gate under power and line up with the next one before accelerating. A recall or a bump across a marker cannot earn a split.

Every pilot also has these three vehicles from the first visit. You can call one on any of the seven planets.

| Vehicle | Seats | Where it works best |
| --- | ---: | --- |
| Kudu 4×4 | 4 | Bring a crew up a steep trail. The long wheelbase and strong grip keep the cabin steady. |
| Springbok | 2 | Take a fast line over a ridge. Long suspension travel softens the landing. Ease off the throttle to tighten a wide turn. |
| Pangolin 6×6 | 2 | Cross broken ground slowly. The middle axle can hold you up when the other wheels span a trench. |

## Call, board and recover

1. Stand on firm, reasonably level ground. Leave room for the vehicle and an open door. Stay clear of people, ramps, tracks, deep water, moving ice and exposed lava.
2. Hold **C** until the communicator opens. Browse the pictures with **←** and **→**. Press **E** to confirm or **Esc** to close. You can still use **Tab → Ground fleet**. In solo use **G** from the book, then **1**, **2** or **3**. In family choose the model and **Call**.
3. Leave the landing area clear. An empty Kestrel needs about three seconds to approach and 3.4 seconds to lower a vehicle from its bay. Add five seconds if it has to fly out and teleport the vehicle aboard first. The camera pulls back to show the tractor beam and eases back after touchdown. Walking away releases the camera. Press **X** to cancel. If delivery stops before pickup, the vehicle stays where it was. After pickup, a blocked or cancelled drop leaves it in the bay. Move to open ground and call again.
4. Walk up and press **E**. In family play the owner takes the wheel. Friends can board the other seats. Keep **W** down to pull away. Use **A/D** to steer, **S** to slow and reverse and **Space** to brake. **K** switches between chase and cabin views. Mouse aim is independent of steering.
5. Stop, then press **E** to park and step out. The same vehicle can be called to another planet once empty and stationary. A passenger or a reconnect reservation keeps it in place. A family pilot has a 15-second reconnect window. The Kestrel's ATV bay stays available for a quad.

## Headlights and braking

The Kudu, Springbok, Pangolin, ATV, tracked fortresses and train start each drive with automatic lights. Low beams and red taillights come on at dusk, in caves and in covered rail tunnels.

Press **L** or click the lights button to cycle through low beams, low beams plus a wide Helios-style roof flood, then off. When automatic low beams are already on, the first press adds the flood. It reaches at least 180 m ahead to light cavern walls and ceilings. The beams follow the vehicle as you turn or climb. Only the driver controls them. Passengers and other pilots see the same setting. Your on-foot torch keeps its own setting.

Hold **S** while moving forward to brake. The rear lamps shine bright red even when the headlights are off. As you start backing up, the white reversing lamps light the ground behind you. **Space** holds the brakes on a wheeled vehicle or train. A family fortress uses **Space** to lift off, so use opposing throttle to brake on the tracks. The fortress retains its flight, landing and hangar controls when off the tracks.

Parked vehicles go dark when you leave. A summoned train can run with automatic lights and briefly light its brakes on arrival. Starting a new drive or restoring a checkpoint resets the override. No lamp settings are written to a save.

## Kestrel transport

Kudu, Springbok and Pangolin each have a dedicated bay alongside the ATV and the four heavy bays. The wrist display and bay controls move the same vehicle. If you left one on another planet, call it to you on foot before picking it up.

- Hover over clear, level ground. Press **H**, choose a vehicle, then deploy it or take the controls at touchdown. In solo keep the ship at least 13 m above the ground.
- To pick up a parked vehicle, use **H** within tractor range. In family you can also hover directly over the highlighted vehicle and press **X**.
- To return with your vehicle, stop in the open and press **C** from the driver's seat. Your Kestrel must be free on this planet. Let passengers out first.
- Press **X** during a transfer to cancel. If the landing site becomes blocked, the vehicle stays aboard.

## Terrain and tracks

Home sets the reference gravity. Lumina has 80% of that pull for wheeled vehicles and Ocean World has 120%. The other worlds fall between them according to the game's globe radii. Walking, flying and water timing keep their existing rules.

Hold **W** to climb or **S** to back out of a crater. The drive automatically gears down on steep ground. If the chassis balances on a crest, keep the key down while it rocks back onto the tyres. Approach a rim slowly to follow the slope into the hole. A fast approach can still launch the Springbok.

Loose stones work the suspension. On a bigger boulder, line up a tyre with a sloping edge and ease forward. Watch the Pangolin lift and roll as each of its three axles takes the weight. If a face is too high for the tyres, reverse and try a lower line. Give solid mineral deposits and large formations room, especially after blasting.

A mature trunk stops the vehicle with a bang. Reverse to clear it. A narrow young tree bends in the direction of travel and lies flat as the rear wheels pass. It grows back over time. Use the cutter if you want timber.

Brake before reaching dust or ice. Expect a longer slide on a wet bank and slow down for the ford. The ATV can cross the 1.2 m crossing. Water deeper than 1.5 m blocks a driven entry. If the level rises around you, back out toward shallower ground. In the air the motor can spin the tyres, but it takes ground contact to accelerate.

The fortresses build speed on their tracks and need more stopping room going downhill. The deck stays level. Keep clear of the ramp when it moves. Sailing, lift, docking and orbital travel retain their usual controls. See [Meridian](MERIDIAN.md) for deck travel.

## Reproduce the checks

Use Node 24 and pnpm 11.25.0 with a fresh checkout. Build with `pnpm install --frozen-lockfile` and `pnpm run build`. Run the checks below on disposable data. The numbered worlds and driving tests use the same support queries as the game.

| Check | Command |
| --- | --- |
| Springs, braking, gravity, steering, bumps, contacts and timing | `pnpm test` |
| Solo terrain, all 28 combinations, old saves and recovery | `node tests/solo-roads.mjs` |
| Kestrel bays, pickup, cancellation and checkpoint restore | `node tests/solo-cargo.mjs` and `node --test tests/family-cargo.test.mjs` |
| Family authority, seats, deliveries, storage and stale input | `pnpm run test:family` |
| Lamp placement, priority, shared controls and station stops | `node --test tests/road-lights.test.mjs tests/family-road-lights.test.mjs` |
| Two real family clients | Set `FAMILY_GROUND=1` and run `node tests/family-browser.mjs`. |
| Travel with delayed updates | `node tests/family-coast.mjs` |

Use `pnpm start` and run `pnpm run test:smoke` in a second terminal. The normal origin is `http://127.0.0.1:4173`. If another install is running, set `CLOUDBREAK_QA_PORT` to the same unused loopback port in both test terminals. Use an empty browser profile.

For Edge captures set `GAME` to the staged index URL and `WWQA` to a new evidence folder. Run these passes separately to avoid competing for the GPU.

- `node tests/solo-driving.cjs` exercises the menus, keys and checkpoints. Set `BASELINE` to the old index URL for a paired slope run.
- `node --test tests/family-offroad.test.mjs tests/ember-stone.test.mjs tests/prospect.mjs` checks Ember climbs, a plasma crater, recovery, rock placement and Home obstacles. On seed 2841 drive along +Z from (852.70, 477) for the one-sided Pangolin climb, (843.95, 288) for a high face, (−798.80, 296) for a mature oak or (−411.51, 850.66) for a young birch.
- `node tests/ground-views.cjs native balanced` checks wheel, chase, underside and seat views. Repeat for `compat` and `webgl`, and for Low, High and Ultra.
- Set `ROAD_LIGHTS=1` to include night driving, reversing, stop lamps, cabin views and the fortress in the ground captures. Use the same flag for `node tests/rail-loop.cjs native balanced` to check the tunnel and for `node tests/family-lamps.mjs` to check a three-vehicle convoy. Set `FAMILY_EVIDENCE` for family screenshots and timings. Gelatin lights surfaces from up to three vehicles, and Three lights them from the closest two in family play or one in solo. Your vehicle takes priority. Every visible vehicle keeps its own lamp faces.
- `node tests/drive-perf.mjs camera` flies a 60-second closed path. Repeat against both builds with different output labels. `node tests/drive-perf.mjs drive --drive` uses timed throttle, steering, braking and reverse inputs. Both reports use measured wall intervals, retain the actual backend and leave unsupported GPU timing empty.
- `node tests/drive-audio.mjs` and `node tests/drive-audio.mjs family` capture the master output for [listening checks](AUDIO.md). The family pass creates a temporary server. Add `--obstacles` for Home impacts, including cabin recordings with music, or `--rocks` for the loose stones on Ember.
- Run `node tests/valley-perf.cjs <read-only-export> <label> native` three times per build with `DEFAULT_EDGE`, `STRESS_VALLEY` and `SOAK_VALLEY` set to 1. Check seed 2841 and 2,351 edits. Repeat separately with `BLOCK=1` for local water.

## Checkpoints and rollback

The wheel impact counters and the size of a flattened tree are optional in existing vehicle and timber records. Crushing the first sapling activates the solo resource clock even with an empty pack. Older saves load without these fields.

Solo reads versions 2–10. Version 9 introduced the garage and active wheel state. Family reads schemas 1–6. A stored model has an identity without a physical vehicle. A deployed model has one owner and a single location. The family server saves transfers in progress. Solo saves the source location until handover. The first upgrade keeps a pre-fleet copy. Do not load a checkpoint with personal cargo into an earlier app.

Before an upgrade, retain the complete older build and a matching frozen data copy. Validate both together in isolation. For a failed switch before play resumes, restore the original app and its matching data together. Once players have made progress, preserve the newest data and repair forward with a compatible reader. Follow the [family operations guide](operations/README.md).
