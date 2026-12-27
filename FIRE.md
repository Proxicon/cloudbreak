# Weapon fire in Cloudbreak Ford

## From a hit to a visible flame

1. Weapon code confirms a terrain contact. The [impact store](src/fire-impacts.ts) samples vegetation and support before the cut. A large cut reports its changed vertices. The store samples the resulting floor and looks for surviving grass in three separated sectors near the edge.
2. A record holds the impact ID, seed, position, slope, vegetation height, surface, initial wind and rain, and three times in simulation seconds. Repeated hits in a live patch extend the clock. An ordinary hit gives three seconds and Flame Arc gives nine. The mark fades over the following 90 seconds. At most 96 recent records live on one planet. Spent marks are the first to leave under pressure.
3. [Solo play](src/expedition.ts) keeps dormant records in memory when travelling. The [family server](server/game.mjs) owns the clock and the effects. It [sends](server/index.mjs) the current list on join, world change or revision. An unchanged frame omits the list. An empty list clears it. Neither a frame nor a saved terrain edit creates a new ignition.
4. Each client [reconstructs the front](src/ground-fire.ts) from the seed and elapsed world time. [The view](src/ground-fire-view.ts) uses the same char field for the ground film and grass tint. A flooded centre ends the flame and gives a brief puff of steam. Dry stone produces sparks. Existing terrain edits, legacy takeoff burns, direct weapon effects and resource recovery keep their separate rules.

## What is simulated

The [spread reference](https://blueprintbin.com/fire-spread-simulation--maxliebscher-fireyjs) describes contact heat, moisture, fuel consumption and smoke transport. The local solver reads alternate buffers at 60 Hz. It uses the strongest of eight neighbouring temperatures, with wind and slope bias, and advects smoke by bilinear sampling. The [numeric tests](tests/fire-reference.test.mjs) exercise the supplied still-air and wind cases at the original rate.

Cloudbreak uses a nine-by-nine patch with 40 cm cells. A seeded mask limits the footprint. Tall vegetation raises the flames and slows the front. Dry bare soil burns only at the contact. The game increases contact transfer for short-lived fires, stops advancing the front after two seconds and uses the remaining burn time for sustained light and cooling. There is no radiative ignition across gaps. Sparks are decorative. A state change never adds player damage or changes traction.

## Drawing and lighting

The [volume reference](https://blueprintbin.com/volumetric-fire-rendering--maxliebscher-fireyjs) informed the independent game shaders. The [existing pinned FireyJS subset](THIRD-PARTY-NOTICES.txt) supplies a shared 3D fuel field. No new upstream source or runtime fetch is required.

* [Gelatin](src/fire-pass.js) draws the visible volumes in one instanced pass. The [shader](src/fire-volume.wgsl) clips the eye ray to resolved terrain depth, traces parcels back to their release time and integrates the flame sheet between samples.
* [Three.js](src/fire-slices.js) uses depth-tested, back-to-front slices through the same field. Solo compatibility mode uses the node material. Direct WebGL and both family fallback URLs use WebGL 2.
* The view spends up to 74 flame volumes on nearby patches, or 26 at reduced detail. Two warm lights follow the nearest burning patches. Reduce flashes suppresses sparks and reduces light variation. See [mixer routing](AUDIO.md).
* [Vehicle exhaust](src/vehicle-light.ts) uses the real nozzle pose, palette and throttle. Every lit port has a halo. A separate four-light pool casts spill onto nearby surfaces. Glow does not generate impact events.

## Reuse and checks

A future candle or campfire can supply its own anchored flame positions to the shared volume batch. Give placed objects their own lifetime, indoor support and save rules. They should not manufacture weapon contacts, excavation or spread.

Build before running the family tests. Run these commands in order because the replay fixture generates temporary modules.

```powershell
node --test tests/fire-reference.test.mjs tests/fire-volume.test.mjs tests/fire-impacts.test.mjs tests/family-fires.test.mjs
node tests/vehicle-exhaust.mjs
node tests/arc74.mjs
node tests/fire-volume-browser.mjs
```

For live checks set `GAME` to the staged index and choose fresh `WWQA` and `FAMILY_EVIDENCE` directories for each capture. Run `node tests/drive-audio.mjs --fires`, `node tests/family-fire-view.mjs` and, with `ROAD_LIGHTS=1`, `node tests/family-lamps.mjs`. Check the remaining burn time on reconnect, the mark after burnout and the silent late join. Compare the same night convoy with and without the six test fires.
