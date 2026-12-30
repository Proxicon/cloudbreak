# Planet flight

[Feature index](../README.md) · [Moon crossing](../moon/README.md) · [Meridian](../../MERIDIAN.md) · [Orbital mining](../../MINING.md#fly-a-mining-run)

## Follow a landmark to the ground

1. Pilot a free Kestrel above 1,500 m and press **T** to choose a planet. The ship arrives in a hover at 18.6 km. You can turn or start your descent while the view sharpens. If you travel aboard Meridian, your ship stays in its berth.
2. Pick a headland, ridge or valley. The globe draws from the same world seed, elevations and surface cuts as the ground. The nearest visible slopes gain detail as you approach. Clouds drift with the weather, shadows cross the surface and sunlight moves across open water as the viewing angle changes.
3. Clear the asteroid field before pressing **V** to land on the planet. Press **V** again to cancel and hover. Look for the same landmark on the way back up. Flight controls, landing clearance and costs are unchanged.

This works on Home, Ember, Frostfall, Lumina, Inferno, Verdara and Ocean World. Each keeps its own terrain and climate. For a longer view of Home, take the [assisted flight to the Moon](../moon/README.md#fly-from-home). Press **F** during the crossing to hover. Aim at Home and press **F** to return. The **Home** range in open space and the altitude over Home at the 44 km outer belt are different readings. From the airless Moon you can still see weather on Home.

## Follow a storm

Look across Home or Verdara for a curved line of cloud towers. Neighbouring towers grow and break apart at different times. Their tops spread downwind into broad, uneven anvils. You can cross an anvil’s shadow over dry ground before entering the rain beneath a denser core. The shadow can linger after the shower weakens.

Pick a storm over a landmark and approach from the side. The view from orbit and the local sky use the same storm and server time. A second pilot can follow it from the ground, even after joining later. Pausing the sun holds the lighting. Storms continue to develop while the world runs.

## Watch a landscape change

A pilot above a river can watch another pilot breach its bank. Look for the cut, then watch the wet area spread or recede. The server sends surface edits and water separately, so a flood can keep moving after digging stops. Home’s reservoir and the water released by the dam are included. A pilot looking back from the Moon also receives Home’s surface and sky.

Distance limits what you can distinguish. The orbital view groups water into 32 m squares and reports a representative level and the flooded fraction. A narrow ditch, a shallow trickle or a single tree may only be visible near the ground. Underground passages stay hidden.

- The overview updates from 1,500 m up. Detailed local water starts updating on descent through 8 km while the overview is still available. Use the local view for depths and landing decisions.
- Large changes arrive in batches and can take longer on a slow connection. If flooding spans more than 660 regions measuring 1,024 m on a side, the display gives nearer regions priority. Beyond that limit, the globe shows the underlying land and sea.

## Graphics and shared weather

**Balanced** on Gelatin WebGPU targets 60 FPS at 1920 × 1080, with a 40–60 FPS goal during busy flights. Results depend on the hardware and scene. In **Options**, adjust **Weather quality** immediately or choose **Low** under **Graphics after reload**, save and exit, then reload. Use `?renderer=webgl` for WebGL 2 compatibility with simpler water shading. Fine detail can take longer to arrive if background workers are unavailable. Graphics choices affect only your browser.

The same client and server handle local and family play. **Sky** changes the clock, sun and wind for everyone on that planet. To compare the same cape under steady sunlight, pause the clock, set the wind to **Calm** and fly down and back. Restore the crew’s settings afterwards.

## Saves and recovery

The server keeps the world, terrain edits and water in the existing save. The orbital view is rebuilt from that state on reconnect. You can rejoin without recreating a planet or clearing browser data. Try a reload if the picture remains stale.

For server operators, use the matching client and server release. This visual update adds no save migration. Before play resumes, a failed rollout can return to the previous release with its paired checkpoint. After play resumes, preserve the newest progress and use a compatible release or forward repair. Follow [checkpoint and rollback guidance](../../operations/README.md#excavation-save-compatibility).
