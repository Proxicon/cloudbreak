import {bounds,type Module} from './modules'
import {descentDuration,descentHeight} from './orbit-approach'
import type {Destination} from './outpost'
import {radii} from './planet-scale.js'

type Pose={x:number,y:number,z:number,yaw:number}
type Pad=Destination['pads'][number]
type Approach={from:Pose,to:Pose,align:number,rise:number,ceiling:number,seconds:number}
type Point={x:number,z:number}
const circuit=Math.round(radii[7]*2*Math.PI)
export const padOffset=(x:number)=>x-circuit*Math.round(x/circuit)
export const padRange=(a:Point,b:Point)=>Math.hypot(padOffset(a.x-b.x),a.z-b.z)
const ease=(s:number)=>s*s*(3-2*s)
const heading=(pad:Pad)=>pad.r*Math.PI/2
const target=(pad:Pad)=>({x:pad.x,y:pad.y+.18,z:pad.z,yaw:heading(pad)})

// Do not let a terrain landing or recall bypass a pad's visit permission.
// Include the full 18 m wing margin even for a wall extending from a cell.
export function lunarObstruction(modules:Module[]|undefined,q:{x:number,y:number,z:number},pad?:string){
  return modules?.some(m=>{
    if(!m.hp||Math.abs(padOffset(m.x-q.x))>41||Math.abs(m.z-q.z)>41)return false
    if(m.k===14&&pad&&m.uid===pad)return false
    const b=bounds(m)
    return q.y<=b.y+b.h+.5&&q.y+9>b.y-b.h&&Math.abs(padOffset(b.x-q.x))<b.w+18&&Math.abs(b.z-q.z)<b.d+18
  })??false
}

// Rise vertically if the pilot requested a low approach. Translate and
// turn clear of the pad, then use the same flare as ordinary V landings.
export function alignLanding(from:Pose,to:Pose):Approach{
  // Use the destination chart across the date line. Otherwise two pads
  // a few metres apart can send the pilot around the whole equator.
  if(Math.abs(from.x-to.x)>circuit/2)from={...from,x:to.x+padOffset(from.x-to.x)}
  const d=padRange(from,to),angle=Math.abs(Math.atan2(Math.sin(to.yaw-from.yaw),Math.cos(to.yaw-from.yaw)))
  const ceiling=Math.max(from.y,to.y+(d>1||angle>.08?48:0))
  const rise=(ceiling-from.y)/45,align=Math.max(.35,d/120,angle/1.55)
  return {from,to,rise,align,ceiling,seconds:rise+align+descentDuration(ceiling-to.y)}
}

export function padPose(plan:Approach,elapsed:number):Pose{
  const {from,to,ceiling,rise,align}=plan
  if(elapsed>=plan.seconds)return to
  if(elapsed<rise)return {...from,y:from.y+(ceiling-from.y)*ease(elapsed/rise)}
  const t=elapsed-rise
  if(t>=align)return {...to,y:to.y+descentHeight(ceiling-to.y,t-align)}
  const u=ease(t/align),turn=Math.atan2(Math.sin(to.yaw-from.yaw),Math.cos(to.yaw-from.yaw))
  return {x:from.x+(to.x-from.x)*u,y:ceiling,z:from.z+(to.z-from.z)*u,yaw:from.yaw+turn*u}
}

// A local V request never drags a ship across the planet. Outside the
// approach area it is still an ordinary terrain landing.
export function padApproach(site:Destination|undefined,from:Pose,blocked:(to:Pose,pad:string)=>boolean){
  if(!site?.pads.length||padRange(site,from)>750)return
  const candidates=site.pads.map(p=>({pad:p.id,to:target(p)}))
    .sort((a,b)=>padRange(from,a.to)-padRange(from,b.to))
  for(const {pad,to} of candidates){
    if(padRange(from,to)>1300||blocked(to,pad))continue
    return {...alignLanding(from,to),pad,beacon:site.id}
  }
  return null
}

export function samePad(site:Destination|undefined,id:string,to:Pose){
  const pad=site?.pads.find(p=>p.id===id)
  return !!pad&&pad.x===to.x&&pad.z===to.z&&pad.y+.18===to.y&&heading(pad)===to.yaw
}
