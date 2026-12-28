// A free jump arrives above the atmosphere, below the asteroid field and
// clear of Meridian's docking level. Distances are metres, times seconds.
export const arrivalAltitude=18600
export const brakingHeight=1500
// Look just below the apparent horizon, easing toward a shallow forward
// view as the terrain fills the screen.
export const arrivalPitch=(radius:number,altitude:number)=>
  -Math.acos(radius/(radius+Math.max(1,altitude)))-.11

// Integrate the existing high-altitude rate (34 + .52h, capped at 3600)
// exactly. Join it to a fourth-power flare with the same velocity at the
// handoff. A small offset gives a finite 1.2 m/s contact instead of
// hovering asymptotically above the landing surface.
const bias=34,rate=.52,limit=3600,pad=.25
const handoff=bias+rate*brakingHeight
const fullSpeedHeight=(limit-bias)/rate
const finalScale=4*(brakingHeight+pad)/handoff
const end=finalScale*(pad/(brakingHeight+pad))**.25
const flareTime=finalScale-end
const coastTime=flareTime+Math.log(limit/handoff)/rate

// The mapping is reversible so solo can integrate a variable frame step
// while the server can resume a persisted route on any fixed tick.
export function descentDuration(height:number){
  if(height<=0)return 0
  if(height<brakingHeight)return finalScale*((height+pad)/(brakingHeight+pad))**.25-end
  if(height<fullSpeedHeight)return flareTime+Math.log((bias+rate*height)/handoff)/rate
  return coastTime+(height-fullSpeedHeight)/limit
}

export function descentHeight(height:number,elapsed:number){
  if(height<=0)return 0
  if(elapsed<=0)return height
  const t=descentDuration(height)-elapsed
  if(t<=0)return 0
  if(t<flareTime)return Math.max(0,(brakingHeight+pad)*((t+end)/finalScale)**4-pad)
  if(t<coastTime)return (handoff*Math.exp((t-flareTime)*rate)-bias)/rate
  return fullSpeedHeight+(t-coastTime)*limit
}
