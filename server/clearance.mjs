import {sweep} from '../src/swell.ts'
import {hullStations,wingContact} from '../src/wing-clearance.ts'

// The hull origin is near the centre of the pressure vessel, unlike the
// Kestrel's landing gear. Intersect the wet column at every hull station
// touched during this tick, including the pods on the outside of a turn.
export function divePath(w,v,q,lift,tick){
  let low=-Infinity,high=Infinity
  const open=w.surface(q.x,q.z,tick)
  const probe=(x,z,u,aft)=>{
    const bed=w.terrain.height(x,z)
    const room=w.passage(x,v.y,z)
    const floor=w.floor(x,z)
    // Above the lip the waves define the free surface. Below it use
    // the actual flood head. A dry cut under a lake is still dry.
    const buried=v.y<bed
    if(buried&&!room)return false
    const wet=buried?room.water:w.water(x,z)
    const bottom=room&&(room.water>=bed||buried)?room.bottom:bed
    const keel=!u&&!aft?2.37:Math.abs(u)>2.5||Math.abs(aft)>5.51?1.54:2.11
    low=Math.max(low,bottom+keel)
    if(floor>bed)high=Math.min(high,floor-5)
    if(buried)high=Math.min(high,room.top-2,wet)
    else if(!u&&!aft)high=Math.min(high,open)
    return wet>bottom+keel&&low<=high
  }
  if(!probe(q.x,q.z,0,0)||!sweep(1,v,v.yaw,q.x,q.z,q.yaw,probe))return false
  if(low>high||low>v.y+1.08||high<v.y-1.08)return false
  q.y=Math.max(low,Math.min(v.y+lift,high))
  return true
}

export function landingFloor(w,v,base){
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
  for(const [side,z,min] of hullStations){
    const x=v.x+side*c+z*s,k=v.z+z*c-side*s
    const y=v.y+min,space=w.passage(x,y,k)
    const floor=space?.bottom??w.terrain.height(x,k)
    base=Math.max(base,floor-min)
  }
  return base
}

export function clearPath(w,v,q,dx,dz){
  // A straight descent spans one vertical interval at each hull station.
  // Probe the highest support in that interval once, including the lips
  // of opened shafts. Sampling every metre from orbit stalls the host.
  if(!dx&&!dz&&v.yaw===q.yaw&&v.y>q.y){
    const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
    for(const [side,aft,low,high] of hullStations){
      const x=v.x+side*c+aft*s,z=v.z+aft*c-side*s
      const top=v.y+high+.02,foot=q.y+low+.02
      const room=w.passage(x,top,z)
      const floor=room?.bottom??Math.max(w.terrain.height(x,z),w.local.rock.floor(x,z,top),w.prospect.floor(x,z,top))
      if(floor>=foot)return false
    }
    return true
  }
  return !wingContact(w.solid.bind(w),v,{x:v.x+dx,z:v.z+dz,y:q.y,yaw:q.yaw})
}
