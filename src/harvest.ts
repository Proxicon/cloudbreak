import type {Hit,Prospect} from './prospect'
import type {Fall} from './outcrops'
import type {Pose} from './cutter'

// Capture the face before it is removed. Peers still need its shape during
// the last pull, including a camera that did not see the preceding strike.
export type Slide=Fall & {start:number,duration:number}
type Contact=Pick<Hit,'id'|'kind'|'x'|'y'|'z'>
export type Harvest=Hit & {progress:number,finished:boolean,slide?:Slide,interval?:number,next?:Contact,links?:Harvest[],miner?:boolean}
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

function aim(p:Pose,target:Pick<Contact,'x'|'y'|'z'>){
  const x=target.x-p.x,y=target.y-p.y-p.eye,z=target.z-p.z
  const flat=Math.hypot(x,z),distance=Math.hypot(flat,y)
  if(flat>1e-8){p.dx=x/flat;p.dz=z/flat}
  if(distance>1e-8){p.flat=flat/distance;p.dy=y/distance}
  return distance
}

// A deposit is a group of up to thirteen separately paid convex patches.
// Use a fresh ray after each paid stroke. A strike changes the authority's
// contact epoch, so collecting a list of hit objects up front is invalid.
function* exposed(q:Prospect,p:Pose,h:Harvest,now:number){
  const site=h.id.split('#')[0]
  const body=q.deposits(h.x,h.z,0).find(b=>b.id===site)
  if(!body)return
  const test={...p}
  for(const [n,patch] of body.patches.entries()){
    if(q.wear(body,n)>=patch.max)continue
    // A half-buried shard can have its centre below the floor. Try the
    // exposed crown and the underside of a hanging vein as well.
    for(const level of [0,.8,-.8]){
      const lean=level*patch.shear*patch.rx
      aim(test,{x:patch.x+Math.cos(patch.yaw)*lean,y:patch.y+level*patch.ry,z:patch.z-Math.sin(patch.yaw)*lean})
      const hit=q.target(test,now)
      if(hit?.shape.type!=='shard'||!hit.id.startsWith(site+'#'))continue
      yield hit
      if(hit.id===site+'#'+n)break
    }
  }
}

// Only an explicit lunar ship lock can power the auxiliary emitters.
// The primary has already struck. All four share one cadence and one
// deposit, while every extra face needs independent clearance and space.
export function lunarBeams(q:Prospect,p:Pose,h:Harvest,now:number,miner:boolean,
  room:number,strike:(hit:Hit)=>ReturnType<Prospect['strike']>){
  const links:Harvest[]=h.links=[]
  let amount=0
  if(!miner||h.shape.type!=='shard')return amount
  h.miner=true
  const seen=new Set([h.id])
  for(const hit of exposed(q,p,h,now)){
    if(seen.has(hit.id)||hit.health===1&&hit.amount>room-amount)continue
    seen.add(hit.id)
    const result=strike(hit)
    if(!result)continue
    amount+=result.amount
    links.push(harvestPulse(hit,undefined,now,h.interval))
    if(links.length===3)break
  }
  return amount
}

// Reacquire only after the entire pulse so that an auxiliary emitter
// cannot remove the next lock target in the same tick.
export function continueDeposit(q:Prospect,p:Pose,h:Harvest,now:number){
  if(!h.finished||h.shape.type!=='shard')return
  const hit=exposed(q,p,h,now).next().value
  if(!hit)return
  const {id,kind,x,y,z}=hit
  h.next={id,kind,x,y,z}
  h.finished=false
}

// Steer from the current authoritative eye towards the previous surface
// contact. The normal hit test still has to find that same resource first.
export function followHarvest(p:Pose,h:Harvest,now:number){
  const target=h.next??(h.slide?slabPosition(h.slide,now):h)
  if(aim(p,target)>p.reach+.001)return 'lost'
  p.strike=[target.x,target.y,target.z]
  return h.slide&&now<h.slide.start+h.slide.duration?'falling':'ready'
}
