import {tankAft,tankHeight,legOffset,legSpan,rackSites} from '../src/oasis-hardware.js'
import {moduleBlocked} from '../src/modules.ts'
import {asteroidHit} from '../src/asteroids.js'
import {fieldAltitude} from '../src/orbital-flight.js'
import {relative,local} from './fleet-pose.mjs'

export const mounted=(g,v)=>g.s.tankers?.find(t=>t.ship===v.id)
export const parked=t=>t.ship===undefined&&t.rack===undefined
export const speed=v=>Math.hypot(v.velocity||0,v.side||0,v.vertical||0)
export function tankPose(g,t){
  if(t.ship)return relative(g.s.fleet[t.ship],0,0,tankAft)
  if(parked(t))return t
  const ark=g.s.fleet.meridian
  // Stay outside the corridor between the seven berths and the launch point.
  return {...relative(ark,rackSites[t.rack],88,836),yaw:ark.yaw+Math.PI}
}
function contact(w,q){
  if(w.p.id===4&&w.local.rock.columns.get(Math.floor(q.x/4)*200001+Math.floor(q.z/4))?.some(
    c=>c.depth>0&&c.low+c.rock+c.depth>q.y-.8&&c.low<q.y+1))return
  const room=w.passage(q.x,q.y,q.z)
  if(room&&room.top!==Infinity)return
  return room?.bottom??w.floor(q.x,q.z)
}

// The four folding supports straddle the vehicle lane. Verify the footprint
// independently of the ship skids, including standing and offline pilots.
export function parkingFeet(g,q,ship,water){
  const w=g.world(q.planet),feet=[]
  for(const x of [-legOffset,legOffset])for(const z of [-legSpan,legSpan]){
    const a=relative(q,x,0,z)
    const y=contact(w,a)
    if(!Number.isFinite(y)||Math.abs(y-q.y)>.6||water.level(g,q.planet,a.x,a.z)>y+.04||
      w.prospect.obstructs(a.x,y+.07,a.z,.48,4)||
      w.p.modules?.length&&moduleBlocked(w.p.modules,a.x,y,a.z,.48,4))return
    feet.push(y-q.y)
  }
  const crowded=(o,radius)=>{
    if(o.planet!==q.planet||Math.abs(o.y-q.y)>8)return false
    const {x,z}=local(q,o)
    return Math.abs(x)<4.1+radius&&Math.abs(z)<2.1+radius
  }
  if(Object.values(g.s.players).some(p=>!p.seat&&crowded(p,.65))||
    Object.values(g.s.fleet).some(o=>o!==ship&&!o.carrier&&crowded(o,o.kind==='Kestrel'?17:4))||
    g.s.tankers.some(t=>!t.ship&&crowded(tankPose(g,t),4)))return
  return feet
}

export function hitchHint(g,v,target){
  if(v.task||v.docked||v.carrier||v.lunar||v.cruise||v.lock||v.inLock||mounted(g,v))return
  let closest
  for(const t of g.s.tankers){
    if(t.ship||target&&target!==t.id)continue
    const at=tankPose(g,t)
    if(at.planet!==v.planet)continue
    const {x,z}=local(v,at),y=at.y-v.y,back=z-tankAft
    const distance=Math.hypot(x,y,back)
    if(distance>180||closest&&distance>=closest.distance)continue
    const angle=Math.atan2(Math.sin(at.yaw-v.yaw),Math.cos(at.yaw-v.yaw))
    const speedOK=speed(v)<=4&&(v.velocity??0)<.8
    const hint=v.pipe?'Retract pipe':Math.abs(angle)>.28?'Turn '+(angle>0?'left':'right')+' to align':
      Math.abs(x)>1.75?'Strafe '+(x>0?'right':'left')+' '+Math.ceil(Math.abs(x))+' m':
      Math.abs(y)>1.4?(y>0?'Rise ':'Descend ')+Math.ceil(Math.abs(y))+' m':
      Math.abs(back)>2.6?(back>0?'Reverse ':'Forward ')+Math.ceil(Math.abs(back))+' m':
      !speedOK?'Slow to a hover':''
    closest={id:t.id,distance,ready:!hint,hint:hint||'E · Link tanker'}
  }
  return closest
}

// The standard clearance sweep ends at the ramp. Sweep the raised tank's
// centre and shoulders as the tail rotates or crosses a terrain section.
export function tankerBlocked(g,v,next,from=v){
  if(!mounted(g,v))return false
  const yaw=next.yaw??v.yaw
  const endpoint={...next,yaw,planet:next.planet??v.planet}
  if(from.planet!==endpoint.planet||Math.hypot(from.x-next.x,from.z-next.z)>512)from=endpoint
  if(Math.max(from.y,next.y)>=fieldAltitude){
    for(const x of [-1.3,1.3]){
      if(asteroidHit(endpoint.planet,relative(from,x,tankHeight,tankAft),relative(endpoint,x,tankHeight,tankAft),2.1,g.s.asteroids))return true
    }
  }
  if(Math.min(from.y,next.y)>3000)return false
  const w=g.world(endpoint.planet),turn=Math.atan2(Math.sin(yaw-from.yaw),Math.cos(yaw-from.yaw))
  const n=Math.max(1,Math.ceil((Math.hypot(next.x-from.x,next.y-from.y,next.z-from.z)+12*Math.abs(turn))/1.4))
  for(let i=1;i<=n;i++){
    const pose={x:from.x+(next.x-from.x)*i/n,y:from.y+(next.y-from.y)*i/n,
      z:from.z+(next.z-from.z)*i/n,yaw:from.yaw+turn*i/n}
    for(const x of [-2.55,0,2.55]){
      const a=relative(pose,x,tankHeight-1.95,tankAft)
      if(w.solid(a.x,a.y,a.z)||w.solid(a.x,a.y+3.9,a.z)||w.prospect.obstructs(a.x,a.y,a.z,1.3,3.9)||
        w.p.modules?.length&&moduleBlocked(w.p.modules,a.x,a.y,a.z,1.4,3.9))return true
    }
  }
  return false
}
