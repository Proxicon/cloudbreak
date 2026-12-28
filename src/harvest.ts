import type {Hit} from './prospect'
import type {Fall} from './outcrops'
import type {Pose} from './cutter'

// Capture the face before it is removed. Peers still need its shape during
// the last pull, including a camera that did not see the preceding strike.
export type Slide=Fall & {start:number,duration:number}
export type Harvest=Hit & {progress:number,finished:boolean,slide?:Slide,interval?:number}
export const harvestTicks=8
export const pulseSeconds=harvestTicks/20
export const miningTicks=(speed:number)=>Math.max(1,Math.round(harvestTicks/speed))
export type Pull={hit:Harvest,scale:number,x:number,y:number,z:number}
export function harvestPulse(hit:Hit,fall?:Fall,start=0,interval=pulseSeconds):Harvest{
  // A formation and its detached slab share one site and one progress bar.
  // The four strikes on the formation do not finish the job or pay out.
  const max=hit.rock==='formation'?8:hit.max
  const health=hit.health+max-hit.max
  const slide=fall?{...fall,start,duration:Math.sqrt(2*Math.max(0,fall.y-fall.bottom)/9.81)}:undefined
  return {...hit,max,health,progress:1-(health-1)/max,finished:health===1,slide,interval}
}

export function slabPosition(slide:Slide,now:number){
  const age=Math.max(0,Math.min(slide.duration,now-slide.start))
  const u=slide.duration?age/slide.duration:1
  return {x:slide.x+slide.dx*u,y:slide.y-4.905*age*age+slide.height*.5,z:slide.z+slide.dz*u}
}

// Steer from the current authoritative eye towards the previous surface
// contact. The normal hit test still has to find that same resource first.
export function followHarvest(p:Pose,h:Harvest,now:number){
  const target=h.slide?slabPosition(h.slide,now):h
  const x=target.x-p.x,y=target.y-p.y-p.eye,z=target.z-p.z
  const flat=Math.hypot(x,z),distance=Math.hypot(flat,y)
  if(distance>p.reach+.001)return 'lost'
  if(flat>1e-8){p.dx=x/flat;p.dz=z/flat}
  if(distance>1e-8){p.flat=flat/distance;p.dy=y/distance}
  p.strike=[target.x,target.y,target.z]
  return h.slide&&now<h.slide.start+h.slide.duration?'falling':'ready'
}
