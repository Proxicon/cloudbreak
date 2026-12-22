import {sweep} from '../src/swell.ts'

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

// Ship-local contact strips. Use the same footprint for automated landing,
// powered descent and the swept path. Offsets are measured above the gear.
const probes=[]
for(let side=-18;side<=18;side+=3){
  const length=Math.abs(side)<=6?9:3
  for(let z=-length;z<=length;z+=3)probes.push([side,z,side||z?1.8:0,Math.abs(side)<=6?8:6])
}

export function landingFloor(w,v,base){
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
  for(const [side,z,min] of probes){
    const x=v.x+side*c+z*s,k=v.z+z*c-side*s
    const y=v.y+min,space=w.passage(x,y,k)
    const floor=space?.bottom??w.terrain.height(x,k)
    base=Math.max(base,floor-min)
  }
  return base
}

export function clearPath(w,v,q,dx,dz){
  const angle=Math.atan2(Math.sin(q.yaw-v.yaw),Math.cos(q.yaw-v.yaw))
  const n=Math.max(1,Math.ceil((Math.hypot(dx,dz,q.y-v.y)+20*Math.abs(angle))/1.8))
  // Old centre-only landings could leave an outer wing buried. Let that
  // exact contact withdraw vertically, never let a clear point enter rock.
  const lift=q.y>v.y&&!dx&&!dz&&!angle
  for(let i=1;i<=n;i++){
    const f=i/n,a=v.yaw+f*angle,c=Math.cos(a),s=Math.sin(a)
    for(const [side,z,low,high] of probes){
      const x=v.x+dx*f+side*c+z*s,k=v.z+dz*f+z*c-side*s
      for(const h of [low,(low+high)/2,high]){
        const y=v.y+h+.02
        if(w.solid(x,y+f*(q.y-v.y),k)&&
           !(lift&&(side||z)&&w.solid(x,y+(i-1)/n*(q.y-v.y),k)))return false
      }
    }
  }
  return true
}
